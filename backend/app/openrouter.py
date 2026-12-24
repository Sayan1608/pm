import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "openai/gpt-oss-120b")


class OpenRouterError(Exception):
    pass


class MissingOpenRouterKey(OpenRouterError):
    pass


def request_completion(message: str) -> str:
    return _request(
        {
            "model": OPENROUTER_MODEL,
            "messages": [{"role": "user", "content": message}],
            "max_tokens": 64,
        }
    )


def request_structured_completion(
    messages: list[dict[str, str]], schema: dict
) -> str:
    return _request(
        {
            "model": OPENROUTER_MODEL,
            "messages": messages,
            "max_tokens": 2048,
            "provider": {"require_parameters": True},
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "board_assistant_response",
                    "strict": True,
                    "schema": schema,
                },
            },
        }
    )


def _request(payload: dict) -> str:
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise MissingOpenRouterKey("OPENROUTER_API_KEY is not configured")

    encoded_payload = json.dumps(payload).encode("utf-8")
    request = Request(
        OPENROUTER_URL,
        data=encoded_payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=30) as response:
            data = json.loads(response.read())
    except HTTPError as error:
        raise OpenRouterError(
            f"OpenRouter returned HTTP {error.code}"
        ) from None
    except (URLError, TimeoutError, OSError):
        raise OpenRouterError("Unable to reach OpenRouter") from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise OpenRouterError("OpenRouter returned an invalid response") from None

    try:
        answer = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise OpenRouterError("OpenRouter response did not include an answer") from None

    if not isinstance(answer, str) or not answer.strip():
        raise OpenRouterError("OpenRouter response did not include an answer")
    return answer.strip()
