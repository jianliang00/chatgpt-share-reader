import { readChatGptShare } from "../src/shareReader.mjs";

const url = process.argv[2];
if (!url) {
  console.error("Usage: npm run smoke -- https://chatgpt.com/share/<id>");
  process.exit(2);
}

const result = await readChatGptShare({
  url,
  includeMetadata: true,
  maxChars: 20000
});

console.log(JSON.stringify(result, null, 2));
