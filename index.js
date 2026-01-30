import 'dotenv/config';
import express from 'express';
import bodyParser from 'body-parser';
import * as lark from '@larksuiteoapi/node-sdk';
import { loadSkillContent } from './skill-loader.js';
import { chatWithSkillWithTools, chatWithSkill, summarizeChatMessages } from './llm.js';
import { getMessageFile, extractTextFromBuffer } from './file-loader.js';
import { getChatMessageList, formatMessagesForSummary } from './chat-history.js';

const FEISHU_APP_ID = process.env.FEISHU_APP_ID;
const FEISHU_APP_SECRET = process.env.FEISHU_APP_SECRET;
const FEISHU_ENCRYPT_KEY = process.env.FEISHU_ENCRYPT_KEY || '';
const SKILL_DIR = process.env.SKILL_DIR || '';

if (!FEISHU_APP_ID || !FEISHU_APP_SECRET) {
  console.error('请在 .env 中配置 FEISHU_APP_ID 和 FEISHU_APP_SECRET');
  process.exit(1);
}

const client = new lark.Client({
  appId: FEISHU_APP_ID,
  appSecret: FEISHU_APP_SECRET,
  appType: lark.AppType.SelfBuild,
  domain: lark.Domain.Feishu,
});

let skillPrompt = '';
try {
  skillPrompt = loadSkillContent(SKILL_DIR || undefined);
  console.log('EPM+FP&A 技能已加载，长度:', skillPrompt.length, '字符');
} catch (e) {
  console.error('加载技能失败:', e.message);
  process.exit(1);
}

const repliedMessageIds = new Set();
const MAX_REPLIED_IDS = 2000;
const chatHistoryMap = new Map();
const MAX_HISTORY_MESSAGES = 10;
const MAX_CHAT_HISTORIES = 500;

const TOOL_LABELS = {
  elasticity_simulation: '价格弹性推演',
  sensitivity_profit: '利润敏感性分析',
  scenario_matrix: '情景对比',
  web_search: '联网搜索',
  knowledge_base_query: '知识库查询',
};

function formatToolCallProcess(toolCallsDetail) {
  if (!toolCallsDetail || toolCallsDetail.length === 0) return '';
  const lines = ['【调用过程】'];
  toolCallsDetail.forEach((tc, i) => {
    const label = TOOL_LABELS[tc.name] || tc.name;
    let param = '';
    if (tc.name === 'elasticity_simulation' && tc.args) {
      const a = tc.args;
      param = `基准销量 ${a.base_volume || '-'}、单价 ${a.base_price ?? '-'} 元、价格变动 ${((a.price_change_pct ?? 0) * 100).toFixed(0)}%、弹性 ${a.elasticity ?? '-'}`;
    } else if (tc.name === 'sensitivity_profit' && tc.args) {
      const leverName = { revenue: '收入', cost: '成本', volume: '销量' }[tc.args.lever] || tc.args.lever;
      param = `基准收入 ${tc.args.revenue ?? '-'} 万、成本 ${tc.args.cost ?? '-'} 万，${leverName}变动 ${((tc.args.change_pct ?? 0) * 100).toFixed(0)}%`;
    } else if (tc.name === 'scenario_matrix' && tc.args && Array.isArray(tc.args.scenarios)) {
      const names = tc.args.scenarios.map((s) => s.name || '未命名').join('、');
      param = `${tc.args.scenarios.length} 个情景：${names}`;
    } else if (tc.name === 'web_search' && tc.args) {
      param = (tc.args.query || '').slice(0, 80);
    } else if (tc.name === 'knowledge_base_query' && tc.args) {
      param = (tc.args.query || '').slice(0, 80);
    } else {
      param = JSON.stringify(tc.args).slice(0, 60);
    }
    lines.push(`${i + 1}. ${label}(${tc.name})：${param}`);
  });
  return lines.join('\n') + '\n\n';
}

/** 去掉控制字符，避免飞书 230001 invalid message content */
function sanitizeForFeishu(str) {
  return (str || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

/** 是否像「总结群消息」的意图 */
function looksLikeSummarizeIntent(text) {
  const t = (text || '').trim().replace(/\s/g, '');
  return (
    /总结群消息|总结群聊|总结本群|总结一下群|总结最近讨论|群消息总结|群聊总结/.test(t) ||
    (/总结/.test(t) && /群|消息|讨论|聊天/.test(t))
  );
}

/** 将回复正文转为飞书 post 富文本：按行分段；去掉 ** 避免裸符号；单行过长截断防 230001 */
function buildPostContent(replyText) {
  const maxLen = 4000;
  let text = replyText.length > maxLen ? replyText.slice(0, maxLen - 3) + '...' : replyText;
  text = sanitizeForFeishu(text).replace(/\*\*([^*]+)\*\*/g, '$1');
  const maxLineLen = 500;
  const lines = text.split(/\n/).map((line) => (line.length > maxLineLen ? line.slice(0, maxLineLen - 1) + '…' : line));
  const content = lines.slice(0, 80).map((line) => [{ tag: 'text', text: line || ' ' }]);
  return { post: { zh_cn: { content } } };
}

const eventDispatcher = new lark.EventDispatcher({
  encryptKey: FEISHU_ENCRYPT_KEY || undefined,
}).register({
  'im.message.receive_v1': async (data) => {
    try {
      const messageId = data.message?.message_id;
      if (repliedMessageIds.has(messageId)) {
        console.log('[跳过] 该消息已回复过 message_id:', messageId);
        return;
      }
      repliedMessageIds.add(messageId);
      if (repliedMessageIds.size > MAX_REPLIED_IDS) {
        const first = repliedMessageIds.values().next().value;
        if (first !== undefined) repliedMessageIds.delete(first);
      }
      console.log('[收到消息] message_id:', messageId, 'type:', data.message?.message_type);
      const chatId = data.message?.chat_id;
      const msgType = data.message?.message_type;

      let text = '';
      let fileKey = '';
      try {
        const rawContent = data.message?.content || '{}';
        const content = typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent;
        if (msgType === 'text') {
          text = (content.text || '').trim();
        } else if (msgType === 'file') {
          fileKey = content.file_key || '';
        } else if (msgType === 'post') {
          text = (content.zh_cn?.content || content.content || '').trim();
          fileKey = content.file_key || '';
        }
      } catch (_) {
        text = '';
        fileKey = '';
      }

      let userContent = '';
      if (fileKey) {
        try {
          console.log('[文件] 下载 message_id:', messageId, 'file_key:', fileKey.slice(0, 20));
          const { buffer } = await getMessageFile(client, messageId, fileKey, 'file');
          const fileText = await extractTextFromBuffer(buffer);
          const cap = 12000;
          userContent = '用户上传了文件，内容如下：\n' + (fileText.length > cap ? fileText.slice(0, cap) + '\n...(已截断)' : fileText) + '\n\n用户说：' + (text || '请根据上述文件内容简要总结或回答。');
        } catch (e) {
          console.error('[文件] 下载或解析失败', e?.message || e);
          userContent = '用户上传了文件，但读取失败：' + (e?.message || String(e)) + '。请把内容复制成文字发给我。';
        }
      } else {
        userContent = text;
      }

      if (!userContent) {
        await client.im.message.reply({
          path: { message_id: messageId },
          data: {
            content: JSON.stringify({ text: '发点啥都行呀～闲聊、算数题、PDF/PPT 都可以丢过来～' }),
            msg_type: 'text',
          },
        });
        return;
      }

      if (looksLikeSummarizeIntent(userContent)) {
        try {
          const messages = await getChatMessageList(client, chatId, { pageSize: 50 });
          const formatted = formatMessagesForSummary(messages);
          if (!formatted.trim()) {
            const hint =
              '当前无法拉取本群历史消息。请确认：1）应用已开通「获取群组中所有消息」权限（飞书后台 - 权限管理）；2）机器人在本群内。';
            const content = buildPostContent(hint);
            await client.im.message.reply({
              path: { message_id: messageId },
              data: { content: JSON.stringify(content), msg_type: 'post' },
            }).catch(() => client.im.message.reply({
              path: { message_id: messageId },
              data: { content: JSON.stringify({ text: hint }), msg_type: 'text' },
            }));
            return;
          }
          const summary = await summarizeChatMessages(formatted);
          const replyText = `【群消息总结】\n\n${summary}`;
          const content = buildPostContent(replyText);
          await client.im.message.reply({
            path: { message_id: messageId },
            data: { content: JSON.stringify(content), msg_type: 'post' },
          }).catch(() => client.im.message.reply({
            path: { message_id: messageId },
            data: { content: JSON.stringify({ text: replyText }), msg_type: 'text' },
          }));
        } catch (e) {
          console.error('[总结群消息]', e?.message || e);
          await client.im.message.reply({
            path: { message_id: messageId },
            data: {
              content: JSON.stringify({
                text: '总结群消息时出错：' + (e?.message || String(e)).slice(0, 200) + '。请确认已开通「获取群组中所有消息」权限。',
              }),
              msg_type: 'text',
            },
          });
        }
        return;
      }

      try {
        const history = (chatHistoryMap.get(chatId) || []).slice(-MAX_HISTORY_MESSAGES);
        // 优先使用环境变量中的「当前日期」，避免服务器系统时间为 2024 等错误年份
        const currentDateStr =
          process.env.CURRENT_DATE?.trim() ||
          (() => {
            const now = new Date();
            return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
          })();
        console.log('[调用LLM] 用户说:', userContent.slice(0, 80).replace(/\n/g, ' '), '历史轮数:', history.length / 2);
        let replyText;
        let toolsUsed = [];
        try {
          const result = await chatWithSkillWithTools(skillPrompt, userContent, { history, currentDate: currentDateStr });
          replyText = result.text;
          toolsUsed = result.toolsUsed || [];
          const toolCallsDetail = result.toolCallsDetail || [];
          if (toolCallsDetail.length > 0) {
            replyText = formatToolCallProcess(toolCallsDetail) + replyText;
          }
        } catch (toolErr) {
          console.warn('[工具调用失败，回退纯文本]', toolErr?.message || toolErr);
          replyText = await chatWithSkill(skillPrompt, userContent, { history, currentDate: currentDateStr });
        }
        const historyToSave = (chatHistoryMap.get(chatId) || []).slice(-MAX_HISTORY_MESSAGES);
        historyToSave.push({ role: 'user', content: userContent });
        historyToSave.push({ role: 'assistant', content: replyText });
        if (historyToSave.length > MAX_HISTORY_MESSAGES) historyToSave.splice(0, historyToSave.length - MAX_HISTORY_MESSAGES);
        chatHistoryMap.set(chatId, historyToSave);
        if (chatHistoryMap.size > MAX_CHAT_HISTORIES) {
          const firstKey = chatHistoryMap.keys().next().value;
          if (firstKey !== undefined) chatHistoryMap.delete(firstKey);
        }
        let content = replyText.length > 4000 ? replyText.slice(0, 3997) + '...' : replyText;
        if (toolsUsed.length > 0) {
          content = content + '\n\n（本次已调用经营推演工具: ' + toolsUsed.join('、') + '）';
        }
        if (content.length > 4000) content = content.slice(0, 3997) + '...';
        content = sanitizeForFeishu(content);
        const postBody = buildPostContent(content);
        const feishuCode = (err) => (err?.response?.data != null && typeof err.response.data === 'object' ? err.response.data.code : null) || err?.code;
        const feishuMsg = (err) => (err?.response?.data != null && typeof err.response.data === 'object' ? err.response.data.msg : null) || err?.message || '';
        try {
          await client.im.message.reply({
            path: { message_id: messageId },
            data: {
              content: JSON.stringify(postBody),
              msg_type: 'post',
            },
          });
          console.log('[已回复] post 富文本，行数:', postBody.post.zh_cn.content.length);
        } catch (postErr) {
          const code = feishuCode(postErr);
          console.warn('[post 回复失败，改用 text]', code, feishuMsg(postErr), postErr?.response?.data);
          try {
            await client.im.message.reply({
              path: { message_id: messageId },
              data: {
                content: JSON.stringify({ text: content }),
                msg_type: 'text',
              },
            });
            console.log('[已回复] text 纯文本');
          } catch (textErr) {
            throw textErr;
          }
        }
      } catch (err) {
        const code = err?.response?.data?.code ?? err?.code;
        const msg = err?.response?.data?.msg ?? err?.message ?? '';
        console.error('LLM 或回复失败:', err?.response?.data || err);
        const fallback = `处理时出错: ${msg}（code: ${code ?? '未知'}）。若为 99991672，请到飞书开放平台「权限管理」开通「以应用身份发消息」后，在「版本管理与发布」里重新发布应用。`;
        try {
          await client.im.message.reply({
            path: { message_id: messageId },
            data: {
              content: JSON.stringify({ text: fallback }),
              msg_type: 'text',
            },
          });
        } catch (replyErr) {
          console.error('回复 fallback 也失败:', replyErr?.response?.data || replyErr);
        }
      }
    } catch (e) {
      console.error('[事件处理异常，已捕获]', e?.response?.data || e?.message || e);
    }
  },
});

const app = express();
app.use(bodyParser.json());
app.use('/webhook/event', lark.adaptExpress(eventDispatcher, { autoChallenge: true }));

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`飞书 EPM 机器人已启动: http://${HOST}:${PORT}`);
  console.log('事件回调地址: POST /webhook/event');
});
