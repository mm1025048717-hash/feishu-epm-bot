/**
 * EPM+FP&A 经营推演可调用工具：定义 + 执行
 * 供 LLM function/tool calling 使用
 */

/** OpenAI 格式的工具定义列表 */
export function getToolDefinitions() {
  return [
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
  ];
}

/**
 * 执行指定工具，返回可读文本结果
 * @param {string} name - 工具名
 * @param {object} args - 参数对象
 * @returns {string} 纯文本结果，供 LLM 或直接展示
 */
export function executeTool(name, args) {
  switch (name) {
    case 'elasticity_simulation':
      return runElasticitySimulation(args);
    case 'sensitivity_profit':
      return runSensitivityProfit(args);
    case 'scenario_matrix':
      return runScenarioMatrix(args);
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
