import 'dotenv/config';
import express from 'express';
import bodyParser from 'body-parser';
import * as lark from '@larksuiteoapi/node-sdk';
import { loadSkillContent } from './skill-loader.js';
import { chatWithSkillWithTools, chatWithSkill } from './llm.js';
import { getMessageFile, extractTextFromBuffer } from './file-loader.js';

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
            content: JSON.stringify({ text: '发点啥都行，闲聊、丢算数题或发 PDF/PPT 都成～' }),
            msg_type: 'text',
          },
        });
        return;
      }

      try {
        console.log('[调用LLM] 用户说:', userContent.slice(0, 80).replace(/\n/g, ' '));
        let replyText;
        let toolsUsed = [];
        try {
          const result = await chatWithSkillWithTools(skillPrompt, userContent);
          replyText = result.text;
          toolsUsed = result.toolsUsed || [];
        } catch (toolErr) {
          console.warn('[工具调用失败，回退纯文本]', toolErr?.message || toolErr);
          replyText = await chatWithSkill(skillPrompt, userContent);
        }
        let content = replyText.length > 4000 ? replyText.slice(0, 3997) + '...' : replyText;
        if (toolsUsed.length > 0) {
          content = content + '\n\n（本次已调用经营推演工具: ' + toolsUsed.join('、') + '）';
        }
        if (content.length > 4000) content = content.slice(0, 3997) + '...';
        await client.im.message.reply({
          path: { message_id: messageId },
          data: {
            content: JSON.stringify({ text: content }),
            msg_type: 'text',
          },
        });
        console.log('[已回复] 长度:', content.length);
      } catch (err) {
        console.error('LLM 或回复失败:', err?.response?.data || err);
        const fallback = `处理时出错: ${err.message}。若为 99991672，请到飞书开放平台「权限管理」开通「以应用身份发消息」并重新发布。`;
        try {
          await client.im.message.reply({
            path: { message_id: messageId },
            data: {
              content: JSON.stringify({ text: fallback }),
              msg_type: 'text',
            },
          });
        } catch (replyErr) {
          console.error('回复 fallback 也失败(多为权限):', replyErr?.response?.data || replyErr);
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
