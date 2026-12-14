import https from "node:https";

const GROQ_CANDIDATE_MODELS = [
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
];

let cachedGroqModel = null;

/**
 * Shared LLM client supporting Groq and Gemini (gemini-2.0-flash) over IPv4 HTTPS.
 */
export const hasLLMConfigured = () =>
  Boolean(process.env.GROQ_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());

const postJsonHttps = ({ hostname, path, headers, payload, timeoutMs }) => {
  const body = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        path,
        method: "POST",
        family: 4, // Avoid intermittent Windows/Node IPv6 TLS stalls
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          ...headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode || 500, text: raw });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("The operation was aborted due to timeout"));
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
};

export const callLLM = async ({
  systemPrompt,
  userPrompt,
  jsonMode = false,
  timeoutMs = 8000,
  temperature = 0,
}) => {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!groqKey && !geminiKey) return null;

  if (groqKey) {
    const modelsToTry = Array.from(
      new Set(
        [process.env.GROQ_MODEL?.trim(), cachedGroqModel, ...GROQ_CANDIDATE_MODELS].filter(
          Boolean
        )
      )
    );

    let lastStatus = 500;
    for (const model of modelsToTry) {
      const res = await postJsonHttps({
        hostname: "api.groq.com",
        path: "/openai/v1/chat/completions",
        headers: { Authorization: `Bearer ${groqKey}` },
        timeoutMs,
        payload: {
          model,
          temperature,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        },
      });

      if (res.status >= 200 && res.status < 300) {
        cachedGroqModel = model;
        const data = JSON.parse(res.text);
        return data.choices?.[0]?.message?.content || null;
      }

      lastStatus = res.status;
      if (res.status !== 404 && res.status !== 400) {
        throw new Error(`Groq HTTP ${res.status}`);
      }
    }

    throw new Error(`Groq HTTP ${lastStatus} (no accessible model)`);
  }

  const res = await postJsonHttps({
    hostname: "generativelanguage.googleapis.com",
    path: `/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
    headers: {},
    timeoutMs,
    payload: {
      generationConfig: {
        temperature,
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
      },
      contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
    },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }
  const data = JSON.parse(res.text);
  return data.candidates?.[0]?.content?.parts?.[0]?.text || null;
};
