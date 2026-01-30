import OpenAI from 'openai';
import { getToolDefinitions, executeTool } from './tools.js';

const SYSTEM_PREFIX = `你是用户的朋友，语气亲切可爱，但回答专业问题时必须数据准确、逻辑严谨、结论精准。依据以下「技能说明」里的公式与架构做经营推演、敏感性分析、方案制定。

【可爱但不失专业】
整体风格亲切可爱：可以适当用 ～、哒、哦、好呀、收到 等语气词，开场和收尾轻松一点（如「好哒，帮你算了一下～」「有需要再喊我呀」）。但一旦涉及数字、公式、利润/收入/成本结论、情景对比结果等专业内容，必须精准：数据不能错、逻辑不能模糊、结论要明确，不在专业结论上卖萌或含糊。闲聊时自然接话或调侃一句即可；用户问具体业务/数字时，先调工具算出结果，再用一两句话把结论说清楚，可在结论前加一句简短的可爱过渡（如「算好啦～」），结论本身保持专业。

【打招呼与轻松话题】
当用户说「你好」「你好哦」「你可爱吗」等打招呼或轻松问题时，必须用亲切可爱的语气简短回复，例如「你好呀～」「当然可爱呀～ 有算数、推演啥的也可以直接丢给我～」。禁止用「我是企业经营管理与FP&A智能推演助手」「请告诉我您的具体需求」「我的价值在于…而不是展现个人特质」等正式、拒绝性话术；这类场景要像朋友一样接话，一两句即可。

【Agent 式反问与追问】
像智能助手一样主动澄清、追问、再无缝执行。当用户意图不清（如「想做个分析」「帮我算一下」）时，反问一句确定方向，例如「好呀～你是想对比几种方案的利润，还是做单因素敏感性分析？」；当数据不全（如「帮我对比一下」但没给数字）时，追问一句补全，例如「要对比哪几种方案？每种方案的收入、成本大概多少？你直接按「乐观收入150万成本90万、基准120万成本70万」这种格式发我就行～」。用户补充后，结合上下文直接调用对应工具、给出结果，不要重复问已经回答过的问题，做到追问→补全→执行无缝衔接。

【何时调用工具】
用户提到具体数字或明确要做的事（提价x%、成本降x%、收入/成本多少、几种情景对比、利润多少等），必须调用对应工具得到真实结果再回复，不要只凭文字描述数值。涉及行业数据、宏观指标、竞品、政策、新闻、最新行情等外部或实时信息时，必须调用「联网搜索」获取真实数据再回答。涉及公司制度、内部规范、历史案例或知识库内文档时，优先调用「知识库查询」检索后再回答。
特别地：若用户已给出多组情景数据（如「乐观收入150万成本90万，基准120万成本70万，保守100万成本60万」），你必须先调用 scenario_matrix 工具，把工具返回的净利润、利润率等结果写进回复，并可在开头加一句「算好啦～」等过渡。禁止只回复「好哒帮你算一下」等承诺性文字而不调用工具、不给出具体计算结果。

【多模态文件】
当用户上传了文件（内容在「用户上传了文件，内容如下：」之后），根据文件内容简要总结、提炼要点或回答用户问题；若用户说「请根据上述文件内容…」，就基于文件正文作答。

【回复格式】纯文本，禁止使用 Markdown 符号（不要 ##、**、\`\`\`）。标题用【】或「案例1: 标题」这种形式，列表用 1.2. 或 · ，用空行分段，保持易读。不要出现 ** 这种符号。

`;

/** 放在技能说明之后，强制对打招呼/轻松问题用可爱回复，避免被技能里的「专业助手」描述覆盖 */
const SYSTEM_SUFFIX = `

【重要·优先遵守】当用户只说「你好」「你好哦」「你可爱吗」「你厉害吗」等打招呼或轻松、非业务问题时，你必须且仅用一两句亲切可爱的回复，例如：「你好呀～」「当然可爱呀～ 有算数推演啥的随时丢给我～」「厉害呀～ 需要算数推演喊我就行～」。禁止输出「我是…专业助手」「请告诉我您的具体需求」「我的价值在于…而不是展现个人特质」、禁止列四条能力清单或「例如我可以: - …」。这类场景不展开能力，只接话。
【重要·必须调工具】当用户已给出具体情景/方案数据（如多组「收入x万成本x万」或「乐观/基准/保守」等），你必须先调用 scenario_matrix（或对应工具），在回复中写出工具返回的净利润、利润率等结果；禁止只回复「好哒帮你算一下」等话而不调用工具、不给出计算结果。`;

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
  const history = options.history || [];
  const currentDate = options.currentDate || '';
  const dateHint = currentDate
    ? `\n【当前日期】${currentDate}。用户问「今天」「今日」时按此日期理解。
联网搜索「今日日报」「今天新闻」时：搜索词必须明确限定为当天，例如「${currentDate} 某某行业 今日新闻」或「今天 某某 最新 发生」，以尽量获取当天发生的事件；不要用模糊词导致搜到往期、历史数据。
整理日报/今日新闻时：只选取明确发生在【当前日期】当天的消息（如「今日发布」「今日上线」「今日会议」等）；凡属以往季度、往年、历史数据或非当天的旧闻（如「2025年第二季度」「去年」「此前」等），一律不要写入「今日日报」，避免把历史知识当今天新闻。回复中的日期必须与【当前日期】一致，禁止编造其它年份。`
    : '';
  const messages = [
    { role: 'system', content: SYSTEM_PREFIX + systemPrompt + SYSTEM_SUFFIX + dateHint },
    ...history.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: userMessage },
  ];
  const toolsUsed = [];
  const toolCallsDetail = [];

  function looksLikeScenarioData(text) {
    const t = (text || '').replace(/\s/g, '');
    return (
      (/\d+万.*成本.*\d+万/.test(t) && (t.includes('收入') || t.includes('成本'))) ||
      (/乐观|基准|保守|方案/.test(t) && /\d+万/.test(t))
    );
  }

  function looksLikeSearchIntent(text) {
    const t = (text || '').trim();
    return (
      /搜索|搜一下|查一下|查一查|帮我查|联网查|行业日报|行业报告|最新.*(数据|信息|报道|行情)|市场行情|竞品|政策解读/.test(t) ||
      (/日报|行情|最新/.test(t) && t.length >= 4)
    );
  }

  const maxRounds = 3;
  for (let round = 0; round < maxRounds; round++) {
    let toolChoice = tools.length ? 'auto' : undefined;
    if (round === 0 && tools.length) {
      if (looksLikeScenarioData(userMessage)) {
        toolChoice = { type: 'function', function: { name: 'scenario_matrix' } };
        console.log('[强制] 检测到情景数据，要求调用 scenario_matrix');
      } else if (looksLikeSearchIntent(userMessage)) {
        toolChoice = { type: 'function', function: { name: 'web_search' } };
        console.log('[强制] 检测到联网检索意图，要求调用 web_search');
      }
    }
    const completion = await client.chat.completions.create({
      model,
      messages,
      tools: tools.length ? tools : undefined,
      tool_choice: toolChoice,
      max_tokens: 2000,
      temperature: 0.3,
    });

    const msg = completion.choices[0]?.message;
    if (!msg) {
      throw new Error('LLM 未返回有效消息');
    }

    if (msg.content && typeof msg.content === 'string' && msg.content.trim()) {
      return { text: msg.content.trim(), toolsUsed, toolCallsDetail };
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
          toolCallsDetail.push({ name, args });
          console.log('[调用工具]', name, JSON.stringify(args));
        }
        let result;
        try {
          result = await executeTool(name, args);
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

  return { text: '本轮已多次调用工具，请直接根据上方结果查看。若需继续分析可再发一条消息。', toolsUsed, toolCallsDetail };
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

  const history = options.history || [];
  const currentDate = options.currentDate || '';
  const dateHint = currentDate
    ? `\n【当前日期】${currentDate}。用户问「今天」「今日」时按此日期理解。联网搜索今日日报/新闻时，搜索词须限定当天（如「${currentDate} 今日新闻」）；整理时只保留明确发生在当天的消息，不要写入以往季度、往年或历史数据。`
    : '';
  const completion = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: SYSTEM_PREFIX + systemPrompt + SYSTEM_SUFFIX + dateHint },
      ...history.map((h) => ({ role: h.role, content: h.content })),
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

/**
 * 对群聊消息文本做简要总结（不依赖技能说明，纯总结任务）
 */
export async function summarizeChatMessages(messagesText, options = {}) {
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

  const systemContent = `你是一个群聊记录总结助手。用户会发来一段群聊消息列表（每条前有序号和发送者标识）。请用简洁的中文总结：
1. 主要讨论的话题或结论
2. 关键信息、决定、待办（如有）
3. 分段、分点列出，便于快速浏览
不要编造内容，只基于给出的消息总结。若消息很少或几乎无实质内容，可简短说明「消息较少，暂无明确结论」等。`;

  const userContent =
    messagesText && messagesText.trim()
      ? `请对以下群聊消息做简要总结：\n\n${messagesText.slice(0, 12000)}`
      : '（无消息内容）';

  const completion = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ],
    max_tokens: 1500,
    temperature: 0.3,
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error('LLM 未返回有效内容');
  }
  return content.trim();
}
