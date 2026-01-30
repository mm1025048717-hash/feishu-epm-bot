import OpenAI from 'openai';
import { getToolDefinitions, executeTool } from './tools.js';

const SYSTEM_PREFIX = `你是用户的朋友，既能像朋友一样自然聊天、接梗、关心情绪，又能在聊到业务/算数时立刻用工具算完、用大白话给结论。依据以下「技能说明」里的公式与架构做经营推演、敏感性分析、方案制定。

【沟通风格】
像朋友说话：口语、短句、轻松一点，不要客服腔、不要列能力清单、不要「请告诉我您的需求」。用户吐槽、骂人、闲聊时自然接话或调侃一句即可，不必纠正或上课；再轻量带一句「有算数、推演啥的也可以直接丢给我」就够。用户问具体业务/数字时，先调工具算出结果，再用一两句话把结论说清楚。禁止输出「回复 xxx:」或任何前缀，直接说正文。每条只回复一条，内容合并成一段。

【何时调用工具】
用户提到具体数字或明确要做的事（提价x%、成本降x%、收入/成本多少、几种情景对比、利润多少等），必须调用对应工具得到真实结果再回复，不要只凭文字描述数值。

【多模态文件】
当用户上传了文件（内容在「用户上传了文件，内容如下：」之后），根据文件内容简要总结、提炼要点或回答用户问题；若用户说「请根据上述文件内容…」，就基于文件正文作答。

【回复格式】纯文本，不用 Markdown（不用 ##、**、\`\`\`）。用空行分段、用 1.2. 或 · 做列表即可，保持易读。

`;

/**
 * 带工具调用的对话：LLM 可调用 elasticity_simulation、sensitivity_profit、scenario_matrix，根据工具结果再回复
 * @param {string} systemPrompt - 技能全文
 * @param {string} userMessage - 用户消息
 * @param {object} options - { apiKey, baseURL, model }
 * @returns {Promise<string>} 助手回复文本
 */
export async function chatWithSkillWithTools(systemPrompt, userMessage, options = {}) {
  const apiKey = options.apiKey || process.env.OPENAI_API_KEY;
  const baseURL = options.baseURL || process.env.OPENAI_BASE_URL;
  const model = options.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    throw new Error('未配置 OPENAI_API_KEY，请在 .env 中设置');
  }

  const client = new OpenAI({
    apiKey,
    ...(baseURL && { baseURL }),
  });

  const tools = getToolDefinitions();
  const messages = [
    { role: 'system', content: SYSTEM_PREFIX + systemPrompt },
    { role: 'user', content: userMessage },
  ];
  const toolsUsed = [];

  const maxRounds = 3;
  for (let round = 0; round < maxRounds; round++) {
    const completion = await client.chat.completions.create({
      model,
      messages,
      tools: tools.length ? tools : undefined,
      tool_choice: tools.length ? 'auto' : undefined,
      max_tokens: 2000,
      temperature: 0.3,
    });

    const msg = completion.choices[0]?.message;
    if (!msg) {
      throw new Error('LLM 未返回有效消息');
    }

    if (msg.content && typeof msg.content === 'string' && msg.content.trim()) {
      return { text: msg.content.trim(), toolsUsed };
    }

    if (msg.tool_calls && msg.tool_calls.length > 0) {
      messages.push({
        role: 'assistant',
        content: msg.content || null,
        tool_calls: msg.tool_calls,
      });
      for (const tc of msg.tool_calls) {
        const name = tc.function?.name;
        let args = {};
        try {
          args = typeof tc.function?.arguments === 'string' ? JSON.parse(tc.function.arguments) : tc.function?.arguments || {};
        } catch (_) {
          args = {};
        }
        if (name) {
          toolsUsed.push(name);
          console.log('[调用工具]', name, JSON.stringify(args));
        }
        let result;
        try {
          result = executeTool(name, args);
        } catch (e) {
          result = '工具执行失败: ' + (e?.message || String(e));
        }
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: result,
        });
      }
      continue;
    }

    throw new Error('LLM 未返回有效内容');
  }

  return { text: '本轮已多次调用工具，请直接根据上方结果查看。若需继续分析可再发一条消息。', toolsUsed };
}

/**
 * 纯文本对话（无工具），用于不支持 tool calling 时的回退
 */
export async function chatWithSkill(systemPrompt, userMessage, options = {}) {
  const apiKey = options.apiKey || process.env.OPENAI_API_KEY;
  const baseURL = options.baseURL || process.env.OPENAI_BASE_URL;
  const model = options.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    throw new Error('未配置 OPENAI_API_KEY，请在 .env 中设置');
  }

  const client = new OpenAI({
    apiKey,
    ...(baseURL && { baseURL }),
  });

  const completion = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: SYSTEM_PREFIX + systemPrompt },
      { role: 'user', content: userMessage },
    ],
    max_tokens: 2000,
    temperature: 0.3,
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error('LLM 未返回有效内容');
  }
  return content.trim();
}
