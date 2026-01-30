/**
 * EPM+FP&A 经营推演可调用工具：定义 + 执行
 * 供 LLM function/tool calling 使用（含联网搜索、知识库查询）
 */

/** OpenAI 格式的工具定义列表 */
export function getToolDefinitions() {
  const list = [
    {
      type: 'function',
      function: {
        name: 'elasticity_simulation',
        description: '价格弹性推演：根据基准销量、基准价格、提价/降价比例和价格弹性系数，计算新销量、新收入、收入变化率、利润影响。用于「提价x%会怎样」「降价对利润影响」等场景。',
        parameters: {
          type: 'object',
          properties: {
            base_volume: { type: 'number', description: '基准销量（件/单位）' },
            base_price: { type: 'number', description: '基准单价（元）' },
            price_change_pct: { type: 'number', description: '价格变动比例，如 0.05 表示提价5%，-0.1 表示降价10%' },
            elasticity: { type: 'number', description: '价格弹性系数，如 1.2 表示价格涨1%销量约跌1.2%' },
            unit_cost: { type: 'number', description: '单位变动成本（元），用于算利润；可选，默认 0' },
          },
          required: ['base_volume', 'base_price', 'price_change_pct', 'elasticity'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'sensitivity_profit',
        description: '利润敏感性分析：给定基准收入、成本，以及某一杠杆（价格/成本/销量）的变动比例，计算新利润与变化率。用于「收入涨10%利润多少」「成本降5%」等。',
        parameters: {
          type: 'object',
          properties: {
            revenue: { type: 'number', description: '基准收入（万元）' },
            cost: { type: 'number', description: '基准成本（万元）' },
            lever: { type: 'string', enum: ['revenue', 'cost', 'volume'], description: '变动杠杆：revenue=收入变动, cost=成本变动, volume=销量变动(收入同比例)' },
            change_pct: { type: 'number', description: '变动比例，如 0.1 表示+10%，-0.05 表示-5%' },
          },
          required: ['revenue', 'cost', 'lever', 'change_pct'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'scenario_matrix',
        description: '情景矩阵：多组「收入、成本」情景，计算每组净利润与利润率，输出表格形式。用于「几种方案对比」「高/中/低情景」。',
        parameters: {
          type: 'object',
          properties: {
            scenarios: {
              type: 'array',
              description: '情景列表，每项为 { name: 情景名称, revenue: 收入(万), cost: 成本(万) }',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: '情景名称，如 乐观/基准/保守' },
                  revenue: { type: 'number', description: '收入（万元）' },
                  cost: { type: 'number', description: '成本（万元）' },
                },
                required: ['name', 'revenue', 'cost'],
              },
            },
          },
          required: ['scenarios'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'web_search',
        description: '联网搜索：获取实时或外部数据。当用户问行业数据、宏观指标、竞品、政策、新闻、最新行情等时调用。若用户要「今日日报」「今天新闻」，query 必须限定为当天发生的事，如「YYYY年M月D日 某某行业 今日新闻」或「今天 某某 最新」，避免搜到往期/历史。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '搜索关键词。要今日/当天新闻时写「某年某月某日 今日新闻」或「今天 某某 最新」；历史数据时写「某年某行业」等' },
            num: { type: 'number', description: '返回条数，默认 5', default: 5 },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'knowledge_base_query',
        description: '查询内外知识库：从已接入的内部文档、制度、外部知识库中检索与问题相关的片段。当用户问公司制度、内部规范、历史案例、知识库内已有文档时优先调用。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '检索问题或关键词' },
            top_k: { type: 'number', description: '返回相关条数，默认 3', default: 3 },
          },
          required: ['query'],
        },
      },
    },
  ];
  return list;
}

/**
 * 执行指定工具，返回可读文本结果（部分工具为异步）
 * @param {string} name - 工具名
 * @param {object} args - 参数对象
 * @returns {Promise<string>} 纯文本结果，供 LLM 或直接展示
 */
export async function executeTool(name, args) {
  switch (name) {
    case 'elasticity_simulation':
      return runElasticitySimulation(args);
    case 'sensitivity_profit':
      return runSensitivityProfit(args);
    case 'scenario_matrix':
      return runScenarioMatrix(args);
    case 'web_search':
      return runWebSearch(args);
    case 'knowledge_base_query':
      return runKnowledgeBaseQuery(args);
    default:
      return `未知工具: ${name}`;
  }
}

function runElasticitySimulation({ base_volume, base_price, price_change_pct, elasticity, unit_cost = 0 }) {
  const new_price = base_price * (1 + price_change_pct);
  const volume_change_pct = -elasticity * price_change_pct;
  const new_volume = base_volume * (1 + volume_change_pct);
  const base_revenue = base_volume * base_price;
  const new_revenue = new_volume * new_price;
  const revenue_change_pct = (new_revenue - base_revenue) / base_revenue;
  const base_profit = base_volume * (base_price - unit_cost);
  const new_profit = new_volume * (new_price - unit_cost);
  const profit_change_pct = base_profit ? (new_profit - base_profit) / base_profit : 0;

  const lines = [
    '价格弹性推演结果',
    '  基准销量 ' + base_volume + '，基准单价 ' + base_price + ' 元，价格变动 ' + (price_change_pct * 100) + '%，弹性 ' + elasticity,
    '  新销量 ' + new_volume.toFixed(0) + '（' + (volume_change_pct * 100).toFixed(1) + '%）',
    '  新收入 ' + new_revenue.toFixed(2) + ' 元（' + (revenue_change_pct * 100).toFixed(1) + '%）',
  ];
  if (unit_cost !== undefined && unit_cost !== 0) {
    lines.push('  基准利润 ' + base_profit.toFixed(2) + ' 元，新利润 ' + new_profit.toFixed(2) + ' 元（' + (profit_change_pct * 100).toFixed(1) + '%）');
  }
  return lines.join('\n');
}

function runSensitivityProfit({ revenue, cost, lever, change_pct }) {
  let new_revenue = revenue;
  let new_cost = cost;
  if (lever === 'revenue') {
    new_revenue = revenue * (1 + change_pct);
  } else if (lever === 'cost') {
    new_cost = cost * (1 + change_pct);
  } else if (lever === 'volume') {
    new_revenue = revenue * (1 + change_pct);
    new_cost = cost * (1 + change_pct);
  }
  const base_profit = revenue - cost;
  const new_profit = new_revenue - new_cost;
  const change_pct_val = base_profit ? ((new_profit - base_profit) / base_profit) : 0;
  const leverName = { revenue: '收入', cost: '成本', volume: '销量' }[lever] || lever;
  return (
    '利润敏感性结果\n' +
    '  基准 收入' + revenue + '万 成本' + cost + '万 利润' + base_profit.toFixed(2) + '万\n' +
    '  ' + leverName + '变动' + (change_pct * 100) + '% 后 新利润 ' + new_profit.toFixed(2) + ' 万，利润变化 ' + (change_pct_val * 100).toFixed(1) + '%'
  );
}

function runScenarioMatrix({ scenarios }) {
  const lines = ['情景对比'];
  for (const s of scenarios) {
    const profit = (s.revenue || 0) - (s.cost || 0);
    const margin = s.revenue ? (profit / s.revenue * 100).toFixed(1) : '-';
    lines.push('  ' + (s.name || '未命名') + '：收入 ' + s.revenue + ' 万，成本 ' + s.cost + ' 万，净利润 ' + profit.toFixed(2) + ' 万，利润率 ' + margin + '%');
  }
  return lines.join('\n');
}

/** 联网搜索：Serper / Tavily / WEB_SEARCH_API_KEY（通用，按 Key 格式走 Tavily） */
async function runWebSearch({ query, num = 5 }) {
  const serperKey = process.env.SERPER_API_KEY;
  const tavilyKey = process.env.TAVILY_API_KEY || process.env.WEB_SEARCH_API_KEY;
  if (!serperKey && !tavilyKey) {
    return '联网搜索未配置：请在 .env 中设置 WEB_SEARCH_API_KEY、TAVILY_API_KEY 或 SERPER_API_KEY 后重启。';
  }
  const limit = Math.min(Math.max(Number(num) || 5, 1), 10);
  try {
    if (serperKey) {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, num: limit }),
      });
      if (!res.ok) {
        const t = await res.text();
        return `搜索请求失败: ${res.status} ${t.slice(0, 200)}`;
      }
      const data = await res.json();
      const organic = data.organic || [];
      const lines = ['联网搜索结果（Serper）'];
      organic.slice(0, limit).forEach((o, i) => {
        lines.push(`  ${i + 1}. ${o.title || ''}\n     ${o.snippet || ''}\n     链接: ${o.link || ''}`);
      });
      if (lines.length === 1) lines.push('  未找到相关结果，可换关键词再试。');
      return lines.join('\n');
    }
    if (tavilyKey) {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          search_depth: 'basic',
          max_results: limit,
          include_answer: true,
        }),
      });
      if (!res.ok) {
        const t = await res.text();
        return `搜索请求失败: ${res.status} ${t.slice(0, 200)}`;
      }
      const data = await res.json();
      const lines = ['联网搜索结果（Tavily）'];
      if (data.answer) lines.push('  摘要: ' + data.answer);
      (data.results || []).slice(0, limit).forEach((r, i) => {
        lines.push(`  ${i + 1}. ${r.title || ''}\n     ${r.content || ''}\n     链接: ${r.url || ''}`);
      });
      if (lines.length <= 1) lines.push('  未找到相关结果，可换关键词再试。');
      return lines.join('\n');
    }
  } catch (e) {
    return '联网搜索异常: ' + (e?.message || String(e));
  }
  return '联网搜索未配置。';
}

/** 知识库查询：调用已配置的 RAG/知识库 API，需配置 KNOWLEDGE_BASE_API_URL */
async function runKnowledgeBaseQuery({ query, top_k = 3 }) {
  const baseUrl = (process.env.KNOWLEDGE_BASE_API_URL || '').trim();
  const apiKey = process.env.KNOWLEDGE_BASE_API_KEY || '';
  if (!baseUrl) {
    return '知识库未配置：请在 .env 中设置 KNOWLEDGE_BASE_API_URL（RAG/检索服务地址），可选 KNOWLEDGE_BASE_API_KEY。';
  }
  const k = Math.min(Math.max(Number(top_k) || 3, 1), 10);
  try {
    const url = baseUrl.replace(/\/$/, '') + '/query';
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = apiKey.startsWith('Bearer ') ? apiKey : `Bearer ${apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, top_k: k }),
    });
    if (!res.ok) {
      const t = await res.text();
      return `知识库请求失败: ${res.status} ${t.slice(0, 300)}`;
    }
    const data = await res.json().catch(() => ({}));
    if (data.answer) return '知识库检索结果\n  ' + data.answer;
    if (Array.isArray(data.chunks)) {
      const lines = ['知识库检索结果'];
      data.chunks.slice(0, k).forEach((c, i) => {
        const text = typeof c === 'string' ? c : (c.content || c.text || JSON.stringify(c));
        lines.push(`  ${i + 1}. ${text.slice(0, 500)}${text.length > 500 ? '...' : ''}`);
      });
      return lines.join('\n');
    }
    if (data.content) return '知识库检索结果\n  ' + data.content;
    return '知识库返回格式暂不支持，请确认接口返回 answer 或 chunks。';
  } catch (e) {
    return '知识库请求异常: ' + (e?.message || String(e));
  }
}
