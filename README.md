# ChatGPT Share Reader

![ChatGPT Share Reader logo](assets/logo.png)

ChatGPT Share Reader is a local Codex plugin that extracts visible text from public ChatGPT shared conversation links.

It provides one MCP tool:

- `read_chatgpt_share`: fetches a `https://chatgpt.com/share/...` page, decodes the embedded loader data, and returns visible user and assistant messages as JSON and Markdown.

The tool does not log into ChatGPT or access private account data. It only reads content returned by the public shared-link page.

## Install

This repository is a Codex plugin. Add it through Codex as a local plugin, or clone it into your personal plugin directory and install it from the Codex app.

```bash
git clone git@github.com:jianliang00/chatgpt-share-reader.git ~/plugins/chatgpt-share-reader
cd ~/plugins/chatgpt-share-reader
npm install
```

## Usage

Ask Codex to read a public ChatGPT shared conversation:

```text
Read this ChatGPT share link: https://chatgpt.com/share/...
```

The plugin returns:

- shared conversation title
- share ID
- visible user and assistant messages
- Markdown transcript
- optional message metadata

By default, it filters out system messages, tool outputs, custom-instruction placeholders, and assistant intermediate commentary.

## Development

```bash
npm install
npm run smoke -- https://chatgpt.com/share/<id>
```

Validate the Codex plugin manifest:

```bash
python3 ~/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py .
```

## License

MIT
