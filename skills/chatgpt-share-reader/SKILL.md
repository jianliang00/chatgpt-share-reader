---
name: chatgpt-share-reader
description: Use when the user asks to read, extract, summarize, convert, or continue from a public ChatGPT shared conversation link.
---

# ChatGPT Share Reader

Use the `read_chatgpt_share` MCP tool when the user provides a `https://chatgpt.com/share/...` link and asks for the conversation content.

Default behavior:

- Extract only visible conversation messages: user messages and assistant final answers.
- Exclude system messages, tool outputs, custom-instruction placeholders, and assistant intermediate commentary.
- Return structured JSON and Markdown so the conversation can be summarized or reused.

Set `includeIntermediate` only when the user explicitly wants assistant commentary/preamble messages that may appear in the public shared page data.
