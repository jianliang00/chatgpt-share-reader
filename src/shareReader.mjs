const SHARE_HOSTS = new Set(["chatgpt.com", "www.chatgpt.com", "chat.openai.com"]);
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/125.0 Safari/537.36";

export class ShareReaderError extends Error {
  constructor(message, code = "share_reader_error") {
    super(message);
    this.name = "ShareReaderError";
    this.code = code;
  }
}

export function normalizeShareUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new ShareReaderError("Expected a valid https://chatgpt.com/share/... URL.", "invalid_url");
  }

  if (url.protocol !== "https:" || !SHARE_HOSTS.has(url.hostname)) {
    throw new ShareReaderError("Only public ChatGPT share URLs are supported.", "unsupported_url");
  }

  if (!url.pathname.startsWith("/share/")) {
    throw new ShareReaderError("Expected a ChatGPT share URL whose path starts with /share/.", "unsupported_url");
  }

  return url.toString();
}

export async function readChatGptShare(options) {
  const {
    url,
    includeIntermediate = false,
    includeMetadata = false,
    maxChars = 200000
  } = options ?? {};

  const normalizedUrl = normalizeShareUrl(url);
  const html = await fetchShareHtml(normalizedUrl);
  const decoded = decodeShareHtml(html);
  const messages = extractVisibleMessages(decoded.route, { includeIntermediate });
  const title = decoded.title || extractTitle(html) || "ChatGPT shared conversation";

  if (messages.length === 0) {
    throw new ShareReaderError(
      "No visible conversation messages were found. The link may require login, be expired, or use a changed page format.",
      "no_messages_found"
    );
  }

  const markdown = truncateString(formatMarkdown({ title, url: normalizedUrl, messages, includeMetadata }), maxChars);
  const resultMessages = messages.map((message) => {
    if (includeMetadata) {
      return message;
    }
    return {
      role: message.role,
      text: message.text
    };
  });

  return {
    url: normalizedUrl,
    shareId: decoded.shareId,
    title,
    messageCount: resultMessages.length,
    messages: resultMessages,
    markdown,
    warnings: decoded.warnings
  };
}

async function fetchShareHtml(url) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.9,zh-CN;q=0.8,zh;q=0.7",
      "user-agent": DEFAULT_USER_AGENT
    }
  });

  if (!response.ok) {
    throw new ShareReaderError(`ChatGPT share page returned HTTP ${response.status}.`, "fetch_failed");
  }

  return response.text();
}

function decodeShareHtml(html) {
  const payloads = extractStreamPayloads(html);
  const warnings = [];

  for (const payload of payloads) {
    const trimmed = payload.trim();
    if (!trimmed.startsWith("[")) {
      continue;
    }

    try {
      const table = JSON.parse(trimmed);
      const root = hydrateDevalueTable(table);
      const route = findShareRoute(root);
      if (!route) {
        warnings.push("Decoded a payload, but did not find the ChatGPT share route data.");
        continue;
      }

      const meta = route.meta ?? {};
      return {
        root,
        route,
        shareId: route.sharedConversationId ?? route.serverResponse?.data?.conversation_id ?? null,
        title: meta.pageTitle ?? meta.title ?? null,
        warnings
      };
    } catch (error) {
      warnings.push(`Skipped an unreadable stream payload: ${error.message}`);
    }
  }

  throw new ShareReaderError(
    "Could not decode the ChatGPT share page data. The page format may have changed.",
    "decode_failed"
  );
}

function extractStreamPayloads(html) {
  const payloads = [];
  const pattern = /streamController\.enqueue\("((?:\\.|[^"\\])*)"\)/g;
  for (const match of html.matchAll(pattern)) {
    try {
      payloads.push(JSON.parse(`"${match[1]}"`));
    } catch {
      // Ignore malformed script fragments and keep scanning.
    }
  }
  return payloads;
}

function hydrateDevalueTable(table) {
  const cache = new Map();

  function hydrateRef(ref) {
    if (ref === -5 || ref === -1 || ref === -2 || ref === -3 || ref === -4) {
      return null;
    }
    if (!Number.isInteger(ref) || ref < 0) {
      return ref;
    }
    if (cache.has(ref)) {
      return cache.get(ref);
    }

    const value = table[ref];
    if (Array.isArray(value)) {
      const output = [];
      cache.set(ref, output);
      output.push(...value.map(hydrateRef));
      return output;
    }
    if (value && typeof value === "object") {
      const output = {};
      cache.set(ref, output);
      for (const [encodedKey, encodedValue] of Object.entries(value)) {
        const key =
          encodedKey.startsWith("_") && /^-?\d+$/.test(encodedKey.slice(1))
            ? hydrateRef(Number(encodedKey.slice(1)))
            : encodedKey;
        output[String(key)] = hydrateRef(encodedValue);
      }
      return output;
    }

    cache.set(ref, value);
    return value;
  }

  return hydrateRef(0);
}

function findShareRoute(root) {
  const loaderData = root?.loaderData;
  if (!loaderData || typeof loaderData !== "object") {
    return null;
  }

  for (const [key, value] of Object.entries(loaderData)) {
    if (key.includes("share") && value?.serverResponse?.data) {
      return value;
    }
  }

  return null;
}

function extractVisibleMessages(route, options) {
  const { includeIntermediate } = options;
  const data = route?.serverResponse?.data ?? {};
  const source = Array.isArray(data.linear_conversation)
    ? data.linear_conversation.map((node) => node?.message ?? node)
    : Object.values(data.mapping ?? {}).map((node) => node?.message).filter(Boolean);

  return source
    .filter(Boolean)
    .map(normalizeMessage)
    .filter((message) => shouldIncludeMessage(message, includeIntermediate));
}

function normalizeMessage(message) {
  const content = message.content ?? {};
  const text = Array.isArray(content.parts)
    ? content.parts.filter((part) => typeof part === "string").join("\n")
    : "";
  const metadata = message.metadata ?? {};

  return {
    id: message.id ?? null,
    role: message.author?.role ?? "unknown",
    channel: message.channel ?? metadata.channel ?? null,
    createdAt: typeof message.create_time === "number" ? new Date(message.create_time * 1000).toISOString() : null,
    status: message.status ?? null,
    text,
    metadata
  };
}

function shouldIncludeMessage(message, includeIntermediate) {
  if (!message.text.trim()) {
    return false;
  }
  if (message.metadata?.is_user_system_message || message.metadata?.user_context_message_data) {
    return false;
  }
  if (message.role === "user") {
    return !message.text.startsWith("Original custom instructions");
  }
  if (message.role !== "assistant") {
    return false;
  }
  if (includeIntermediate) {
    return message.channel === "final" || message.channel === "commentary" || message.channel == null;
  }
  return message.channel === "final" || message.channel == null;
}

function formatMarkdown({ title, url, messages, includeMetadata }) {
  const lines = [`# ${title}`, "", `Source: ${url}`, ""];

  for (const [index, message] of messages.entries()) {
    const label = message.role === "assistant" ? "Assistant" : "User";
    lines.push(`## ${index + 1}. ${label}`);
    if (includeMetadata) {
      const bits = [];
      if (message.id) bits.push(`id=${message.id}`);
      if (message.channel) bits.push(`channel=${message.channel}`);
      if (message.createdAt) bits.push(`createdAt=${message.createdAt}`);
      if (bits.length) {
        lines.push(`_${bits.join(", ")}_`);
        lines.push("");
      }
    }
    lines.push(message.text.trim());
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

function truncateString(value, maxChars) {
  if (!Number.isInteger(maxChars) || maxChars <= 0 || value.length <= maxChars) {
    return value;
  }
  return `${value.slice(0, maxChars)}\n\n[truncated at ${maxChars} characters]`;
}

function extractTitle(html) {
  const match = html.match(/<title>(.*?)<\/title>/is);
  if (!match) {
    return null;
  }
  return decodeHtml(match[1]).replace(/^ChatGPT\s*-\s*/i, "").trim();
}

function decodeHtml(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
