'use strict';
/* 接口集成测试：本地 mock server，不触真实网络。
   覆盖 apiChat 的字段/重试/错误码，chatRetry 的重试与熔断，modelWrite 的压缩循环。
   运行：node --test tests/api.test.js */
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./lib/harness');
const { startMock, okReply, errReply, emptyReply } = require('./lib/mockapi');

const CHAT_PATH = '/v1/chat/completions';

async function setup(handler) {
  const mock = await startMock(handler);
  const ctx = loadApp({ fetch: globalThis.fetch });
  const { S, RT } = ctx.__app;
  S.settings.baseURL = mock.url;   // apiBase() 会补 /v1
  S.settings.key = 'test-key';
  RT.halt = null;
  const chatRequests = () => mock.requests.filter(r => r.url === CHAT_PATH);
  return { ctx, mock, S, RT, chatRequests };
}

describe('apiChat', () => {
  it('成功返回正文，请求默认带 thinking disabled', async () => {
    const t = await setup((url) => {
      if (url === CHAT_PATH) return okReply('这是模型正文。');
      return { status: 404, json: {} };
    });
    const out = await t.ctx.apiChat([{ role: 'user', content: 'hi' }], 1000);
    assert.equal(out, '这是模型正文。');
    const reqs = t.chatRequests();
    assert.equal(reqs.length, 1);
    assert.deepEqual(reqs[0].body.thinking, { type: 'disabled' });
    assert.equal(reqs[0].body.max_tokens, 1000);
    await t.mock.close();
  });

  it('400 提示 thinking 不支持时，自动去掉该字段重试', async () => {
    const t = await setup((url, body, nth) => {
      if (url !== CHAT_PATH) return { status: 404, json: {} };
      if (nth === 0) return errReply(400, 'Unknown parameter: thinking');
      return okReply('重试成功。');
    });
    const out = await t.ctx.apiChat([], 800);
    assert.equal(out, '重试成功。');
    const reqs = t.chatRequests();
    assert.equal(reqs.length, 2);
    assert.ok(reqs[0].body.thinking, '第一次带 thinking');
    assert.equal(reqs[1].body.thinking, undefined, '第二次不带 thinking');
    await t.mock.close();
  });

  it('finish_reason=length 的空返回抛 length 错误', async () => {
    const t = await setup((url) => {
      if (url === CHAT_PATH) return emptyReply('length');
      return { status: 404, json: {} };
    });
    await assert.rejects(t.ctx.apiChat([], 800), e => e.code === 'length');
    await t.mock.close();
  });

  it('402 映射为 quota，401 映射为 auth', async () => {
    const t1 = await setup((url) => url === CHAT_PATH ? errReply(402, 'Payment Required') : { status: 404 });
    await assert.rejects(t1.ctx.apiChat([], 800), e => e.code === 'quota');
    await t1.mock.close();

    const t2 = await setup((url) => url === CHAT_PATH ? errReply(401, 'Invalid API Key') : { status: 404 });
    await assert.rejects(t2.ctx.apiChat([], 800), e => e.code === 'auth');
    await t2.mock.close();
  });
});

describe('chatRetry', () => {
  it('前两次空返回，第三次成功，共请求 3 次', async () => {
    const t = await setup((url, body, nth) => {
      if (url !== CHAT_PATH) return { status: 404, json: {} };
      if (nth < 2) return emptyReply('length');
      return okReply('第三次才成功。');
    });
    const out = await t.ctx.chatRetry([], 800);
    assert.equal(out, '第三次才成功。');
    assert.equal(t.chatRequests().length, 3);
    await t.mock.close();
  });

  it('quota 错误触发熔断，不重试且写入 RT.halt', async () => {
    const t = await setup((url) => url === CHAT_PATH ? errReply(402, '余额不足') : { status: 404 });
    await assert.rejects(t.ctx.chatRetry([], 800), e => e.code === 'quota');
    assert.equal(t.chatRequests().length, 1);
    assert.equal(t.RT.halt && t.RT.halt.code, 'quota');
    await t.mock.close();
  });

  it('熔断后再调用直接被拦', async () => {
    const t = await setup((url) => url === CHAT_PATH ? errReply(402, '欠费') : { status: 404 });
    await assert.rejects(t.ctx.chatRetry([], 800), () => true);
    await assert.rejects(t.ctx.apiChat([], 800), /已停止/);
    assert.equal(t.chatRequests().length, 1); // 第二次没真正发请求
    await t.mock.close();
  });
});

describe('modelWrite', () => {
  it('首版超字数，压缩循环后拿到合格正文', async () => {
    const t = await setup((url, body, nth) => {
      if (url !== CHAT_PATH) return { status: 404, json: {} };
      const good = t.ctx.planBatch(1)[0].body;
      if (nth === 0) return okReply(good + '多余修饰。'.repeat(30));
      return okReply(good);
    });
    const it = t.ctx.planBatch(1)[0];
    const out = await t.ctx.modelWrite(it);
    const c = t.ctx.checkArticle({ body: out, title: it.title, coins: it.coins });
    assert.equal(c.charOK, true);
    assert.equal(c.all, true);
    assert.ok(t.chatRequests().length >= 2, '至少经历一次压缩请求');
    await t.mock.close();
  });
});
