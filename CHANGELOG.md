# Changelog

## 0.1.2

- ClawHub build under the ClawHub id `@desearch-ai/openclaw-plugin`. The README points to the npm package `openclaw-plugin-desearch`.
- Links to desearch.ai and the Console carry referral tags.
- Search through the Desearch MCP `search-api` tool; snippets come from its best matching passage.

## 0.1.1

- Publish on npm as `openclaw-plugin-desearch`. No change to search behavior.

## 0.1.0

- Register Desearch as an OpenClaw web_search provider.
- Search through the Desearch MCP service with query and count parameters.
- Validate input, bound requests to 30 seconds, and redact upstream errors.
