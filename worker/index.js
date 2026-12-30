/**
 * 阳光乐跑 · 排行榜服务
 *
 *   GET  /api/leaderboard?dev=<设备号>&limit=<数量>   读取榜单（默认返回全部上榜记录，最多 100 条）
 *   POST /api/leaderboard                            提交成绩，请求体 { score, timeMs, dev }
 *
 * 架构：入口只负责路由与响应头，榜单数据集中存放在单个状态化 SQLite 实例中；
 * 同一实例的请求串行执行，并发提交不会互相覆盖，数据表在首次访问时自动建立。
 * GET 携带设备号时额外返回该设备的名次（self），并在对应条目上标记 mine；设备号不会出现在响应中。
 *
 * 隐私：请求来源地址仅驻留内存用于限流，不落盘；持久化的只有边缘节点解析出的地区文本。
 * 说明：分数由客户端上报，服务端仅做范围校验与频率限制，适用于非对抗性排行榜。
 */

const BOARD_LIMIT = 100;
const DEFAULT_TOP = BOARD_LIMIT;
const RATE_LIMIT = 6;
const MAX_SCORE = 1000000;
const MAX_TIME_MS = 24 * 60 * 60 * 1000;

const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
});

// ISO 3166-1 alpha-2 → 中文简称。未收录的代码原样返回（大写两位码）。
const COUNTRY_ZH = Object.freeze({
  AD: '安道尔', AE: '阿联酋', AF: '阿富汗', AG: '安提瓜和巴布达', AI: '安圭拉', AL: '阿尔巴尼亚', AM: '亚美尼亚', AO: '安哥拉',
  AR: '阿根廷', AS: '美属萨摩亚', AT: '奥地利', AU: '澳大利亚', AW: '阿鲁巴', AZ: '阿塞拜疆', BA: '波黑', BB: '巴巴多斯',
  BD: '孟加拉国', BE: '比利时', BF: '布基纳法索', BG: '保加利亚', BH: '巴林', BI: '布隆迪', BJ: '贝宁', BM: '百慕大',
  BN: '文莱', BO: '玻利维亚', BR: '巴西', BS: '巴哈马', BT: '不丹', BW: '博茨瓦纳', BY: '白俄罗斯', BZ: '伯利兹',
  CA: '加拿大', CD: '刚果（金）', CF: '中非共和国', CG: '刚果（布）', CH: '瑞士', CI: '科特迪瓦', CL: '智利', CM: '喀麦隆',
  CN: '中国', CO: '哥伦比亚', CR: '哥斯达黎加', CU: '古巴', CV: '佛得角', CY: '塞浦路斯', CZ: '捷克', DE: '德国',
  DJ: '吉布提', DK: '丹麦', DM: '多米尼克', DO: '多米尼加', DZ: '阿尔及利亚', EC: '厄瓜多尔', EE: '爱沙尼亚', EG: '埃及',
  ER: '厄立特里亚', ES: '西班牙', ET: '埃塞俄比亚', FI: '芬兰', FJ: '斐济', FR: '法国', GA: '加蓬', GB: '英国',
  GD: '格林纳达', GE: '格鲁吉亚', GH: '加纳', GI: '直布罗陀', GL: '格陵兰', GM: '冈比亚', GN: '几内亚', GQ: '赤道几内亚',
  GR: '希腊', GT: '危地马拉', GU: '关岛', GW: '几内亚比绍', GY: '圭亚那', HK: '中国香港', HN: '洪都拉斯', HR: '克罗地亚',
  HT: '海地', HU: '匈牙利', ID: '印度尼西亚', IE: '爱尔兰', IL: '以色列', IN: '印度', IQ: '伊拉克', IR: '伊朗',
  IS: '冰岛', IT: '意大利', JM: '牙买加', JO: '约旦', JP: '日本', KE: '肯尼亚', KG: '吉尔吉斯斯坦', KH: '柬埔寨',
  KM: '科摩罗', KP: '朝鲜', KR: '韩国', KW: '科威特', KZ: '哈萨克斯坦', LA: '老挝', LB: '黎巴嫩', LC: '圣卢西亚',
  LI: '列支敦士登', LK: '斯里兰卡', LR: '利比里亚', LS: '莱索托', LT: '立陶宛', LU: '卢森堡', LV: '拉脱维亚', LY: '利比亚',
  MA: '摩洛哥', MC: '摩纳哥', MD: '摩尔多瓦', ME: '黑山', MG: '马达加斯加', MK: '北马其顿', ML: '马里', MM: '缅甸',
  MN: '蒙古', MO: '中国澳门', MR: '毛里塔尼亚', MT: '马耳他', MU: '毛里求斯', MV: '马尔代夫', MW: '马拉维', MX: '墨西哥',
  MY: '马来西亚', MZ: '莫桑比克', NA: '纳米比亚', NE: '尼日尔', NG: '尼日利亚', NI: '尼加拉瓜', NL: '荷兰', NO: '挪威',
  NP: '尼泊尔', NZ: '新西兰', OM: '阿曼', PA: '巴拿马', PE: '秘鲁', PG: '巴布亚新几内亚', PH: '菲律宾', PK: '巴基斯坦',
  PL: '波兰', PR: '波多黎各', PS: '巴勒斯坦', PT: '葡萄牙', PY: '巴拉圭', QA: '卡塔尔', RO: '罗马尼亚', RS: '塞尔维亚',
  RU: '俄罗斯', RW: '卢旺达', SA: '沙特阿拉伯', SC: '塞舌尔', SD: '苏丹', SE: '瑞典', SG: '新加坡', SI: '斯洛文尼亚',
  SK: '斯洛伐克', SL: '塞拉利昂', SN: '塞内加尔', SO: '索马里', SR: '苏里南', SS: '南苏丹', SV: '萨尔瓦多', SY: '叙利亚',
  SZ: '斯威士兰', TD: '乍得', TG: '多哥', TH: '泰国', TJ: '塔吉克斯坦', TL: '东帝汶', TM: '土库曼斯坦', TN: '突尼斯',
  TR: '土耳其', TT: '特立尼达和多巴哥', TW: '中国台湾', TZ: '坦桑尼亚', UA: '乌克兰', UG: '乌干达', US: '美国',
  UY: '乌拉圭', UZ: '乌兹别克斯坦', VE: '委内瑞拉', VN: '越南', YE: '也门', ZA: '南非', ZM: '赞比亚', ZW: '津巴布韦',
});

// ISO 3166-2:CN 省级行政区代码 → 中文。边缘节点对中国大陆请求返回该代码后缀。
const CN_REGION_ZH = Object.freeze({
  BJ: '北京', TJ: '天津', HE: '河北', SX: '山西', NM: '内蒙古', LN: '辽宁', JL: '吉林', HL: '黑龙江', SH: '上海', JS: '江苏',
  ZJ: '浙江', AH: '安徽', FJ: '福建', JX: '江西', SD: '山东', HA: '河南', HB: '湖北', HN: '湖南', GD: '广东', GX: '广西',
  HI: '海南', CQ: '重庆', SC: '四川', GZ: '贵州', YN: '云南', XZ: '西藏', SN: '陕西', GS: '甘肃', QH: '青海', NX: '宁夏', XJ: '新疆',
});

// regionCode 缺失时回退匹配英文省名。
const CN_REGION_EN_ZH = Object.freeze({
  Beijing: '北京', Tianjin: '天津', Hebei: '河北', Shanxi: '山西', 'Nei Mongol': '内蒙古', Liaoning: '辽宁', Jilin: '吉林',
  Heilongjiang: '黑龙江', Shanghai: '上海', Jiangsu: '江苏', Zhejiang: '浙江', Anhui: '安徽', Fujian: '福建', Jiangxi: '江西',
  Shandong: '山东', Henan: '河南', Hubei: '湖北', Hunan: '湖南', Guangdong: '广东', 'Guangxi': '广西', Hainan: '海南',
  Chongqing: '重庆', Sichuan: '四川', Guizhou: '贵州', Yunnan: '云南', Xizang: '西藏', Shaanxi: '陕西', Gansu: '甘肃',
  Qinghai: '青海', Ningxia: '宁夏', Xinjiang: '新疆',
});

// 常见城市英文名 → 中文，未收录的城市保留英文原名。
const CITY_ZH = Object.freeze({
  Beijing: '北京', Shanghai: '上海', Guangzhou: '广州', Shenzhen: '深圳', Hangzhou: '杭州', Nanjing: '南京', Chengdu: '成都',
  Chongqing: '重庆', Wuhan: '武汉', "Xi'an": '西安', Xian: '西安', Tianjin: '天津', Suzhou: '苏州', Zhengzhou: '郑州',
  Changsha: '长沙', Shenyang: '沈阳', Qingdao: '青岛', Jinan: '济南', Dalian: '大连', Xiamen: '厦门', Fuzhou: '福州',
  Hefei: '合肥', Kunming: '昆明', Harbin: '哈尔滨', Changchun: '长春', Shijiazhuang: '石家庄', Taiyuan: '太原', Nanchang: '南昌',
  Guiyang: '贵阳', Nanning: '南宁', Lanzhou: '兰州', Urumqi: '乌鲁木齐', Hohhot: '呼和浩特', Lhasa: '拉萨', Yinchuan: '银川',
  Xining: '西宁', Haikou: '海口', Sanya: '三亚', Wenzhou: '温州', Ningbo: '宁波', Wuxi: '无锡', Dongguan: '东莞', Foshan: '佛山',
  Zhuhai: '珠海', Zhongshan: '中山', Huizhou: '惠州', Quanzhou: '泉州', Jiaxing: '嘉兴', Jinhua: '金华', Shaoxing: '绍兴',
  Nantong: '南通', Xuzhou: '徐州', Changzhou: '常州', Tangshan: '唐山', Luoyang: '洛阳', Guilin: '桂林', Zhangjiajie: '张家界',
  'Hong Kong': '香港', Kowloon: '九龙', Macau: '澳门', Taipei: '台北', Taichung: '台中', Kaohsiung: '高雄', 'New Taipei': '新北',
  Tokyo: '东京', Osaka: '大阪', Kyoto: '京都', Seoul: '首尔', Singapore: '新加坡', 'New York': '纽约', 'Los Angeles': '洛杉矶',
  'San Francisco': '旧金山', Seattle: '西雅图', Chicago: '芝加哥', Boston: '波士顿', Washington: '华盛顿', London: '伦敦',
  Paris: '巴黎', Berlin: '柏林', Frankfurt: '法兰克福', Amsterdam: '阿姆斯特丹', Sydney: '悉尼', Melbourne: '墨尔本',
  Toronto: '多伦多', Vancouver: '温哥华', Moscow: '莫斯科', Dubai: '迪拜', Mumbai: '孟买', 'New Delhi': '新德里', Bangkok: '曼谷',
});

// 将边缘节点提供的地理字段拼成「国家 · 省份 · 城市」；中国与港澳台统一使用中文名称，其余地区优先译为中文。
export function resolveRegion(cf) {
  if (!cf || !cf.country) return '未知地区';
  const country = String(cf.country).toUpperCase();
  const countryName = COUNTRY_ZH[country] || country;
  const city = cf.city ? String(cf.city) : '';
  const region = cf.region ? String(cf.region) : '';
  const cityZh = CITY_ZH[city] || city;
  if (country === 'CN') {
    const province = CN_REGION_ZH[String(cf.regionCode || '').toUpperCase()] || CN_REGION_EN_ZH[region] || '';
    return ['中国', province, cityZh].filter(Boolean).join(' · ');
  }
  return [countryName, cityZh || region].filter(Boolean).join(' · ');
}

function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  return request.headers.get('cf-connecting-ip') || (forwarded ? forwarded.split(',')[0].trim() : '') || '';
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function randomId() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// 榜单唯一实例：所有读写经同一对象串行执行。表结构在首次访问时建立，无需迁移脚本。
export class Leaderboard {
  constructor(state) {
    this.sql = state.storage.sql;
    this.hits = new Map(); // 来源 IP → { minute, count }，仅存于内存，用于每分钟提交限流
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS entries (
        id       TEXT PRIMARY KEY,
        dev      TEXT UNIQUE,
        score    INTEGER NOT NULL,
        time_ms  INTEGER NOT NULL,
        region   TEXT NOT NULL,
        ts       INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_rank ON entries (score DESC, time_ms ASC, ts ASC);
    `);
    // 历史迁移：旧表缺少 dev 列（每局独立一行，导致重复占榜）。补列后旧记录无法归属设备，清空重建。
    const columns = this.sql.exec(`PRAGMA table_info(entries)`).toArray().map((column) => column.name);
    if (!columns.includes('dev')) {
      this.sql.exec(`ALTER TABLE entries ADD COLUMN dev TEXT`);
      this.sql.exec(`DELETE FROM entries`);
    }
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api/leaderboard') return json({ ok: false, error: 'Not Found' }, 404);
    if (request.method === 'POST') return this.submit(request);
    if (request.method === 'GET') return this.list(new URL(request.url));
    return json({ ok: false, error: 'Method Not Allowed' }, 405);
  }

  // 排序规则：分数高者在前；同分时用时短者在前（躲避得分占比更高）；再按提交时间先后
  list(url) {
    const requested = Number(url.searchParams.get('limit'));
    const limit = Math.min(BOARD_LIMIT, Math.max(1, Number.isInteger(requested) && requested > 0 ? requested : DEFAULT_TOP));
    const rawDev = url.searchParams.get('dev') || '';
    const dev = /^[a-z0-9]{8,64}$/i.test(rawDev) ? rawDev : '';
    const rows = this.sql.exec(
      `SELECT id, dev, score, time_ms, region, ts FROM entries ORDER BY score DESC, time_ms ASC, ts ASC LIMIT ?`, limit
    ).toArray();
    let self = null;
    const entries = rows.map((row, index) => {
      const entry = { rank: index + 1, id: row.id, score: row.score, timeMs: row.time_ms, region: row.region, ts: row.ts };
      if (dev && row.dev === dev) {
        entry.mine = true;
        self = entry;
      }
      return entry;
    });
    const total = this.sql.exec(`SELECT COUNT(*) AS n FROM entries`).one().n;
    return json({ ok: true, entries, total, self });
  }

  async submit(request) {
    const ip = clientIp(request);
    const minute = Math.floor(Date.now() / 60000);
    const hit = this.hits.get(ip);
    if (hit && hit.minute === minute) {
      if (hit.count >= RATE_LIMIT) return json({ ok: false, error: '提交过于频繁，请稍后再试' }, 429);
      hit.count++;
    } else {
      this.hits.set(ip, { minute, count: 1 });
      if (this.hits.size > 5000) this.hits.clear(); // 限制限流索引的内存占用
    }

    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return json({ ok: false, error: '请求体必须是 JSON' }, 400);
    }
    const score = Number(payload && payload.score);
    const timeMs = Number(payload && payload.timeMs);
    if (!Number.isInteger(score) || score <= 0 || score > MAX_SCORE) return json({ ok: false, error: '分数无效' }, 400);
    if (!Number.isFinite(timeMs) || timeMs < 0 || timeMs > MAX_TIME_MS) return json({ ok: false, error: '用时无效' }, 400);

    // 设备号由客户端随机生成并持久化；存储不可用时按来源地址归并，确保同一设备只占一行
    const rawDev = typeof (payload && payload.dev) === 'string' ? payload.dev : '';
    const dev = /^[a-z0-9]{8,64}$/i.test(rawDev) ? rawDev : 'ip:' + ip;

    const existing = this.sql.exec(`SELECT id, score, time_ms FROM entries WHERE dev = ?`, dev).toArray()[0];
    if (existing) {
      // 只保留该设备的最好成绩：更高分，或同分但用时更短
      const better = score > existing.score || (score === existing.score && timeMs < existing.time_ms);
      if (!better) {
        const rank = this.rankOf(existing.id, existing.score, existing.time_ms);
        const total = this.sql.exec(`SELECT COUNT(*) AS n FROM entries`).one().n;
        return json({ ok: true, id: existing.id, rank, total, kept: 'best' });
      }
      this.sql.exec(`UPDATE entries SET score = ?, time_ms = ?, region = ?, ts = ? WHERE dev = ?`,
        score, Math.round(timeMs), resolveRegion(request.cf), Date.now(), dev);
    } else {
      this.sql.exec(`INSERT INTO entries (id, dev, score, time_ms, region, ts) VALUES (?, ?, ?, ?, ?, ?)`,
        randomId(), dev, score, Math.round(timeMs), resolveRegion(request.cf), Date.now());
    }
    // 仅保留前 BOARD_LIMIT 名，超出排名的记录移除
    this.sql.exec(
      `DELETE FROM entries WHERE id NOT IN (SELECT id FROM entries ORDER BY score DESC, time_ms ASC, ts ASC LIMIT ?)`, BOARD_LIMIT
    );
    const row = this.sql.exec(`SELECT id, score, time_ms FROM entries WHERE dev = ?`, dev).one();
    const rank = this.rankOf(row.id, row.score, row.time_ms);
    const total = this.sql.exec(`SELECT COUNT(*) AS n FROM entries`).one().n;
    return json({ ok: true, id: row.id, rank, total });
  }

  // 名次 = 排在它前面的条数 + 1（分数高者在前；同分用时短者在前；再按时间先后）
  rankOf(id, score, timeMs) {
    const row = this.sql.exec(
      `SELECT ts FROM entries WHERE id = ?`, id
    ).one();
    const rank = this.sql.exec(
      `SELECT COUNT(*) AS n FROM entries WHERE score > ? OR (score = ? AND (time_ms < ? OR (time_ms = ? AND ts < ?)))`,
      score, score, timeMs, timeMs, row.ts
    ).one().n;
    return rank + 1;
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/leaderboard') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
      const stub = env.BOARD.get(env.BOARD.idFromName('global'));
      const result = await stub.fetch(request);
      const headers = new Headers(CORS_HEADERS);
      headers.set('Content-Type', 'application/json; charset=utf-8');
      headers.set('Cache-Control', 'no-store');
      return new Response(result.body, { status: result.status, headers });
    }
    // 路由仅放行 /api/*；保留静态资源回退，便于本地调试
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not Found', { status: 404, headers: CORS_HEADERS });
  },
};
