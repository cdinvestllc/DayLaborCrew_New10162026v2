"""Optional AI provider selection for DayLaborCrew.

Groq is accessed through the already-pinned OpenAI Python client using Groq's
documented OpenAI-compatible endpoint. Emergent remains supported as a
secondary provider. With neither configured, callers can retain deterministic
rules-based behavior.
"""
import os
from typing import Mapping


GROQ_BASE_URL = "https://api.groq.com/openai/v1"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"
EMERGENT_MODEL = ("gemini", "gemini-3-flash-preview")


class AIProviderUnavailable(RuntimeError):
    """Raised when no usable AI provider is configured."""


def resolve_ai_provider(environ: Mapping[str, str] | None = None) -> str | None:
    """Return the selected provider: groq, emergent, or None.

    AI_PROVIDER accepts auto (default), groq, emergent, or none.
    In auto mode Groq is selected when its key exists; otherwise Emergent is
    selected when its key exists. A failed provider call does not silently
    switch vendors: matching falls back to rules and the assistant reports
    that it is temporarily unavailable.
    """
    env = os.environ if environ is None else environ
    preference = (env.get("AI_PROVIDER") or "auto").strip().lower()
    if preference not in {"auto", "groq", "emergent", "none"}:
        raise AIProviderUnavailable("AI_PROVIDER must be auto, groq, emergent, or none")
    if preference == "none":
        return None

    groq_key = (env.get("GROQ_API_KEY") or "").strip()
    emergent_key = (env.get("EMERGENT_LLM_KEY") or "").strip()

    if preference == "groq":
        if groq_key:
            return "groq"
        raise AIProviderUnavailable("GROQ_API_KEY is not configured")
    if preference == "emergent":
        if emergent_key:
            return "emergent"
        raise AIProviderUnavailable("EMERGENT_LLM_KEY is not configured")

    if groq_key:
        return "groq"
    if emergent_key:
        return "emergent"
    return None


async def complete_chat(
    system_prompt: str,
    user_prompt: str,
    *,
    timeout: float = 25,
) -> str:
    """Return one assistant response from the configured provider."""
    provider = resolve_ai_provider()
    if provider is None:
        raise AIProviderUnavailable("No AI provider is configured")

    if provider == "groq":
        # openai is already pinned in backend/requirements.txt; Groq documents
        # compatibility with this client and the base URL below.
        from openai import AsyncOpenAI

        client = AsyncOpenAI(
            api_key=os.environ["GROQ_API_KEY"].strip(),
            base_url=GROQ_BASE_URL,
            timeout=timeout,
        )
        try:
            response = await client.chat.completions.create(
                model=(os.getenv("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip(),
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.2,
            )
            answer = response.choices[0].message.content
            if not isinstance(answer, str) or not answer.strip():
                raise ValueError("Groq returned an empty assistant response")
            return answer.strip()
        finally:
            await client.close()

    # Keep the existing Emergent provider optional and import it only when used.
    import asyncio
    import uuid
    from emergentintegrations.llm.chat import LlmChat, UserMessage

    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"].strip(),
        session_id=str(uuid.uuid4()),
        system_message=system_prompt,
    ).with_model(*EMERGENT_MODEL)
    answer = await asyncio.wait_for(
        chat.send_message(UserMessage(text=user_prompt)),
        timeout=timeout,
    )
    answer = str(answer or "").strip()
    if not answer:
        raise ValueError("Emergent returned an empty assistant response")
    return answer
