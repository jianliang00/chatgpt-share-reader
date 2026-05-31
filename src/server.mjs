import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readChatGptShare, ShareReaderError } from "./shareReader.mjs";

const server = new McpServer({
  name: "chatgpt-share-reader",
  version: "0.1.0"
});

server.registerTool(
  "read_chatgpt_share",
  {
    title: "Read ChatGPT Share Link",
    description:
      "Extract visible user and assistant messages from a public https://chatgpt.com/share/... conversation.",
    inputSchema: {
      url: z.string().url(),
      includeIntermediate: z
        .boolean()
        .optional()
        .describe("Include assistant commentary/preamble messages when present. Defaults to false."),
      includeMetadata: z.boolean().optional().describe("Include message IDs, channels, and timestamps."),
      maxChars: z.number().int().min(1000).max(500000).optional()
    }
  },
  async (args) => {
    try {
      const result = await readChatGptShare(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2)
          }
        ],
        structuredContent: result
      };
    } catch (error) {
      const payload = {
        error: error instanceof ShareReaderError ? error.code : "unexpected_error",
        message: error.message
      };
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify(payload, null, 2)
          }
        ],
        structuredContent: payload
      };
    }
  }
);

await server.connect(new StdioServerTransport());
