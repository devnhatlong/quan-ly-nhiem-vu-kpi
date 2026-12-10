/*
  Đổ DỮ LIỆU DEMO để xem giao diện: nhiệm vụ đủ trạng thái, kế hoạch năm →
  quý → tháng → tuần (kế thừa, chuyển tiếp, gắn nhiệm vụ), hồ sơ chuyên ngành
  cho cả 8 phân hệ.

  Cần chạy seed-test-data.js trước (đơn vị TMKH + 6 tài khoản), và server đã
  khởi động ít nhất một lần (danh mục lĩnh vực).

  Cách chạy (đứng ở thư mục server):
    node scripts/seed-demo-data.js           đổ dữ liệu (đã đổ rồi thì bỏ qua)
    node scripts/seed-demo-data.js --clean   gỡ toàn bộ dữ liệu demo đã đổ
    node scripts/seed-demo-data.js --reset   gỡ rồi đổ lại (ngày tính theo hôm nay)

  Mọi thứ script thêm vào được ghi trong collection `demo_seed`; --clean chỉ
  gỡ đúng những thứ đó. Kế hoạch / nhiệm vụ do người dùng tự tạo không bị
  đụng (nội dung demo thêm vào kế hoạch có sẵn cũng được gỡ riêng từng dòng).
  Không chạy khi NODE_ENV=production.
*/
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const ROOT = path.resolve(__dirname, '..');
const { ObjectId } = mongoose.Types;
const CLEAN = process.argv.includes('--clean');
const RESET = process.argv.includes('--reset');
const TZ = 'Asia/Ho_Chi_Minh';
const DAY = 86_400_000;

function readEnv(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

// ------------------------------------------------------------------ ngày

const TODAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const YEAR = Number(TODAY.slice(0, 4));

function utc(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function ymd(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
/** Ngày cách hôm nay `n` ngày (YYYY-MM-DD). */
const d = (n) => ymd(utc(TODAY) + n * DAY);
/** Thời điểm cách hiện tại `n` ngày, lúc `h` giờ (giờ VN). */
const at = (n, h = 9) => new Date(utc(d(n)) + (h - 7) * 3_600_000);

function isoWeekOf(day) {
  const t = utc(day);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  const thursday = t + (3 - dow) * DAY;
  const year = new Date(thursday).getUTCFullYear();
  return { year, week: Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY / 7) + 1 };
}
function weekRange(year, week) {
  const jan4 = Date.UTC(year, 0, 4);
  const dow = (new Date(jan4).getUTCDay() + 6) % 7;
  const monday = jan4 - dow * DAY + (week - 1) * 7 * DAY;
  return { start: ymd(monday), end: ymd(monday + 6 * DAY) };
}
const pad = (n) => String(n).padStart(2, '0');

// ------------------------------------------------------------------ chính

async function main() {
  const env = { ...readEnv(path.join(ROOT, '.env')), ...process.env };
  if (env.NODE_ENV === 'production') {
    throw new Error('Không đổ dữ liệu demo trên môi trường production.');
  }
  const uri =
    `mongodb://${encodeURIComponent(env.DB_USERNAME)}:${encodeURIComponent(env.DB_PASSWORD)}` +
    `@${env.DB_HOST}:${env.DB_PORT || '27017'}/${env.DB_NAME}` +
    `?authSource=${encodeURIComponent(env.DB_AUTH_SOURCE)}`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  const manifest = db.collection('demo_seed');

  if (CLEAN || RESET) await clean(db, manifest);
  if (CLEAN) return;
  if (await manifest.findOne({ _id: 'demo' })) {
    console.log('Dữ liệu demo đã có. Chạy với --reset để đổ lại, --clean để gỡ.');
    return;
  }
  // Ghi bảng kê cả khi lỗi giữa chừng - để --clean vẫn gỡ được phần đã đổ.
  const created = { tasks: [], plans: [], planItems: [], dossiers: [], counters: [] };
  try {
    await seed(db, created);
  } finally {
    if (created.tasks.length || created.plans.length || created.planItems.length || created.dossiers.length || created.counters.length) {
      await manifest.replaceOne({ _id: 'demo' }, { at: new Date(), today: TODAY, ...created }, { upsert: true });
    }
  }
}

async function clean(db, manifest) {
  const m = await manifest.findOne({ _id: 'demo' });
  if (!m) {
    console.log('Chưa có dữ liệu demo để gỡ.');
    return;
  }
  const r1 = await db.collection('tasks').deleteMany({ _id: { $in: m.tasks } });
  await db.collection('task_histories').deleteMany({ taskId: { $in: m.tasks } });
  const hrefs = [
    ...m.tasks.map((id) => `/tasks/${String(id)}`),
    ...m.dossiers.map((id) => `/dossiers/${String(id)}`),
  ];
  if (hrefs.length) await db.collection('notifications').deleteMany({ href: { $in: hrefs } });
  const r2 = await db.collection('plans').deleteMany({ _id: { $in: m.plans } });
  for (const { planId, itemIds } of m.planItems) {
    await db.collection('plans').updateOne(
      { _id: planId },
      { $pull: { items: { _id: { $in: itemIds } } } },
    );
  }
  // Nhiệm vụ demo gắn vào nội dung kế hoạch của người dùng.
  await db.collection('plans').updateMany(
    { 'items.taskIds': { $in: m.tasks } },
    { $pull: { 'items.$[].taskIds': { $in: m.tasks } } },
  );
  const r3 = await db.collection('dossiers').deleteMany({ _id: { $in: m.dossiers } });
  // Trả lại bộ đếm mã như trước khi đổ (nếu sau đó không ai tạo thêm).
  for (const c of m.counters ?? []) {
    await db
      .collection(c.collection)
      .updateOne({ _id: c.key, seq: c.after }, { $set: { seq: c.before } });
  }
  await manifest.deleteOne({ _id: 'demo' });
  console.log(
    `Đã gỡ demo: ${r1.deletedCount} nhiệm vụ, ${r2.deletedCount} kế hoạch, ` +
      `${m.planItems.reduce((s, p) => s + p.itemIds.length, 0)} nội dung trong kế hoạch có sẵn, ` +
      `${r3.deletedCount} hồ sơ.`,
  );
}

async function seed(db, created) {
  const dept = await db.collection('departments').findOne({ code: 'TMKH' });
  if (!dept) throw new Error('Chưa có đơn vị TMKH - chạy scripts/seed-test-data.js trước.');
  const users = await db
    .collection('users')
    .find({ departmentId: dept._id })
    .project({ username: 1, fullName: 1, rank: 1, supervisorId: 1 })
    .toArray();
  const U = Object.fromEntries(users.map((u) => [u.username, u]));
  for (const name of ['truongban', 'phoban1', 'phoban2', 'troly1', 'troly2', 'troly3']) {
    if (!U[name]) throw new Error(`Thiếu tài khoản ${name} - chạy scripts/seed-test-data.js trước.`);
  }
  const fieldRows = await db.collection('fields').find().toArray();
  if (!fieldRows.length) throw new Error('Chưa có danh mục lĩnh vực - khởi động server một lần.');
  const F = Object.fromEntries(fieldRows.map((f) => [f.code, f._id]));
  const name = (u) => `${u.rank ? `${u.rank} ` : ''}${u.fullName || u.username}`;
  const H = U.truongban;
  const P1 = U.phoban1;
  const P2 = U.phoban2;
  const T1 = U.troly1;
  const T2 = U.troly2;
  const T3 = U.troly3;
  const supervisorOf = (u) => users.find((x) => String(x._id) === String(u.supervisorId)) ?? null;

  // ---------------------------------------------------------------- bộ đếm
  async function reserve(collection, key, count) {
    const row = await db
      .collection(collection)
      .findOneAndUpdate({ _id: key }, { $inc: { seq: count } }, { upsert: true, returnDocument: 'after' });
    const after = (row?.seq ?? row?.value?.seq) || count;
    const existing = created.counters.find((c) => c.collection === collection && c.key === key);
    if (existing) existing.after = after;
    else created.counters.push({ collection, key, before: after - count, after });
    return Array.from({ length: count }, (_, i) => after - count + i + 1);
  }

  // ---------------------------------------------------------------- nhiệm vụ
  /**
   * k: kiểu demo -
   *  done | done-late | active | new | waiting | overdue | confirm | review | extension
   */
  const TASKS = [
    // Đã hoàn thành
    { k: 'done', content: 'Tổng hợp báo cáo kết quả thực hiện nhiệm vụ quý III', field: 'KH', owner: T1, assigner: P2, type: 'REGULAR', priority: 'NORMAL', start: -80, due: -62, doneAt: -64, eval: 'GOOD', output: 'Báo cáo quý III' },
    { k: 'done', content: 'Xây dựng dự toán ngân sách năm sau (dự thảo lần 1)', field: 'NS', owner: P1, assigner: H, type: 'KEY', priority: 'VERY_HIGH', start: -60, due: -30, doneAt: -33, eval: 'EXCELLENT', output: 'Dự thảo dự toán', collab: [T2] },
    { k: 'done', content: 'Rà soát danh mục mua sắm tập trung quý IV', field: 'MS', owner: T2, assigner: P1, type: 'REGULAR', priority: 'HIGH', start: -40, due: -20, doneAt: -21, eval: 'COMPLETED', output: 'Danh mục mua sắm' },
    { k: 'done', content: 'Tổ chức huấn luyện PCCC cho lực lượng tại chỗ', field: 'AT', owner: T3, assigner: P2, type: 'REGULAR', priority: 'HIGH', start: -35, due: -15, doneAt: -16, eval: 'GOOD', output: 'Biên bản huấn luyện' },
    { k: 'done-late', content: 'Cập nhật sổ theo dõi văn bản đi / đến tháng 10', field: 'VB', owner: T1, assigner: P2, type: 'REGULAR', priority: 'NORMAL', start: -45, due: -35, doneAt: -31, eval: 'COMPLETED', output: 'Sổ theo dõi' },
    { k: 'done', content: 'Báo cáo sơ kết Cuộc vận động 50 sáu tháng', field: 'CVD50', owner: T2, assigner: H, type: 'KEY', priority: 'HIGH', start: -70, due: -50, doneAt: -52, eval: 'EXCELLENT', output: 'Báo cáo sơ kết' },
    { k: 'done', content: 'Kiểm tra kỹ thuật xe ô tô trước mùa mưa bão', field: 'XM', owner: T3, assigner: P2, type: 'UNEXPECTED', priority: 'HIGH', start: -25, due: -10, doneAt: -11, eval: 'GOOD', output: 'Biên bản kiểm tra' },
    // Đang thực hiện
    { k: 'active', content: 'Xây dựng kế hoạch công tác năm sau của Ban', field: 'KH', owner: P1, assigner: H, type: 'KEY', priority: 'VERY_HIGH', start: -12, due: 15, progress: 60, output: 'Kế hoạch năm', collab: [T1, T2],
      parts: [
        { title: 'Thu thập số liệu, đánh giá năm nay', weight: 30, progress: 100, output: 'Bảng số liệu', due: -3, confirmed: true },
        { title: 'Dự thảo kế hoạch', weight: 40, progress: 70, output: 'Dự thảo', due: 6 },
        { title: 'Xin ý kiến, hoàn chỉnh, trình ký', weight: 30, progress: 0, output: 'Kế hoạch trình ký', due: 15 },
      ] },
    { k: 'active', content: 'Tổng hợp nhu cầu kinh phí huấn luyện năm sau', field: 'NS', owner: T2, assigner: P1, type: 'REGULAR', priority: 'HIGH', start: -8, due: 5, progress: 45, output: 'Bảng tổng hợp nhu cầu' },
    { k: 'active', content: 'Chuẩn bị nội dung hội thi tìm hiểu pháp luật', field: 'HT', owner: T3, assigner: P2, type: 'REGULAR', priority: 'NORMAL', start: -10, due: 12, progress: 30, output: 'Bộ câu hỏi, thể lệ' },
    { k: 'active', content: 'Theo dõi tiến độ đề tài "Số hoá quản lý kế hoạch"', field: 'DT', owner: T1, assigner: P2, type: 'KEY', priority: 'HIGH', start: -30, due: 40, progress: 55, output: 'Báo cáo tiến độ đề tài',
      parts: [
        { title: 'Khảo sát quy trình hiện tại', weight: 25, progress: 100, output: 'Báo cáo khảo sát', due: -15, confirmed: true },
        { title: 'Xây dựng mẫu biểu số hoá', weight: 35, progress: 80, output: 'Bộ mẫu biểu', due: 10 },
        { title: 'Chạy thử, đánh giá', weight: 40, progress: 15, output: 'Biên bản chạy thử', due: 40 },
      ] },
    { k: 'active', content: 'Rà soát hồ sơ thanh lý tài sản kho K2', field: 'KT', owner: T2, assigner: P1, type: 'REGULAR', priority: 'NORMAL', start: -5, due: 3, progress: 70, output: 'Danh mục thanh lý' },
    { k: 'active', content: 'Soạn thảo quy chế phối hợp với các phòng', field: 'PH', owner: P2, assigner: H, type: 'REGULAR', priority: 'NORMAL', start: -6, due: 20, progress: 20, output: 'Dự thảo quy chế', collab: [T1, T3] },
    // Chưa thực hiện
    { k: 'new', content: 'Lập kế hoạch kiểm tra an toàn kho xăng dầu', field: 'AT', owner: T3, assigner: P2, type: 'REGULAR', priority: 'HIGH', start: 0, due: 9, output: 'Kế hoạch kiểm tra' },
    { k: 'new', content: 'Tổng hợp báo cáo tháng 12', field: 'KH', owner: T1, assigner: P2, type: 'REGULAR', priority: 'NORMAL', start: 5, due: 18, output: 'Báo cáo tháng' },
    { k: 'new', content: 'Chuẩn bị tài liệu tập huấn nghiệp vụ kế hoạch', field: 'HL', owner: T2, assigner: P1, type: 'REGULAR', priority: 'NORMAL', start: 2, due: 25, output: 'Tài liệu tập huấn' },
    // Chờ phối hợp
    { k: 'waiting', content: 'Đối chiếu số liệu quyết toán với phòng Tài chính', field: 'NS', owner: T2, assigner: P1, type: 'REGULAR', priority: 'HIGH', start: -9, due: 6, progress: 40, output: 'Biên bản đối chiếu', waiting: 'Chờ phòng Tài chính gửi số liệu quyết toán tháng 11' },
    { k: 'waiting', content: 'Hoàn thiện hồ sơ khắc phục sau kiểm tra của trên', field: 'KP', owner: T1, assigner: H, type: 'KEY', priority: 'VERY_HIGH', start: -14, due: 4, progress: 65, output: 'Báo cáo khắc phục', waiting: 'Chờ phòng Hậu cần xác nhận đã sửa chữa nhà kho' },
    // Quá hạn
    { k: 'overdue', content: 'Báo cáo tình hình sử dụng xe tháng 11', field: 'XM', owner: T3, assigner: P2, type: 'REGULAR', priority: 'NORMAL', start: -15, due: -4, progress: 50, output: 'Báo cáo' },
    { k: 'overdue', content: 'Cập nhật danh sách đề xuất mua sắm bổ sung', field: 'MS', owner: T2, assigner: P1, type: 'UNEXPECTED', priority: 'HIGH', start: -12, due: -2, progress: 80, output: 'Danh sách đề xuất' },
    { k: 'overdue', content: 'Lưu trữ hồ sơ kế hoạch quý III vào kho lưu trữ', field: 'VB', owner: T1, assigner: P2, type: 'REGULAR', priority: 'NORMAL', start: -30, due: -9, progress: 30, output: 'Mục lục hồ sơ', originalDue: -16, extensions: 1 },
    // Chờ xác nhận hoàn thành
    { k: 'confirm', content: 'Báo cáo kết quả kiểm tra kho trạm đợt 2', field: 'KT', owner: T3, assigner: P2, type: 'REGULAR', priority: 'HIGH', start: -20, due: 1, progress: 100, output: 'Báo cáo kiểm tra', stage: 'DEPUTY' },
    { k: 'confirm', content: 'Tổng kết công tác huấn luyện năm', field: 'HL', owner: P1, assigner: H, type: 'KEY', priority: 'VERY_HIGH', start: -25, due: 2, progress: 100, output: 'Báo cáo tổng kết', stage: 'HEAD' },
    // Đề nghị gia hạn
    { k: 'extension', content: 'Xây dựng phương án PCCC khu nhà làm việc', field: 'AT', owner: T1, assigner: P2, type: 'REGULAR', priority: 'HIGH', start: -10, due: 2, progress: 40, output: 'Phương án PCCC', extDue: 12, extReason: 'Chờ đơn vị PCCC địa phương góp ý phương án' },
    // Tự khai chờ duyệt
    { k: 'review', content: 'Hỗ trợ phòng Chính trị tổng hợp số liệu thi đua', field: 'PH', owner: T2, type: null, priority: null, start: -3, due: 3, progress: 50, output: 'Bảng số liệu' },
  ];

  const deptCode = dept.code || 'NV';
  const counterKey = `${deptCode}-${YEAR}`;
  const nums = await reserve('task_counters', counterKey, TASKS.length);
  const taskDocs = [];
  const histories = [];
  TASKS.forEach((t, i) => {
    const _id = new ObjectId();
    const assignedAt = at(t.start, 8);
    const progress =
      t.k.startsWith('done') || t.k === 'confirm'
        ? 100
        : t.parts
          ? Math.round(t.parts.reduce((s, p) => s + p.weight * p.progress, 0) / 100)
          : (t.progress ?? 0);
    const status = t.k.startsWith('done')
      ? 'COMPLETED'
      : t.k === 'confirm'
        ? 'PENDING_CONFIRMATION'
        : t.k === 'review'
          ? 'PENDING_REVIEW'
          : 'IN_PROGRESS';
    const workState =
      status !== 'IN_PROGRESS' ? null : t.k === 'waiting' ? 'WAITING' : progress > 0 ? 'ACTIVE' : 'NOT_STARTED';
    const sup = supervisorOf(t.owner);
    const assigner = t.assigner ?? null;
    const doc = {
      _id,
      code: `${counterKey}-${pad(nums[i]).padStart(3, '0')}`,
      departmentId: dept._id,
      source: t.k === 'review' ? 'SELF_REPORTED' : 'ASSIGNED',
      content: t.content,
      basis: t.k === 'review' ? 'Đề nghị của phòng Chính trị' : 'Kế hoạch công tác của Ban',
      fieldId: F[t.field] ?? null,
      output: t.output ?? '',
      type: t.type,
      priority: t.priority,
      createdById: assigner?._id ?? t.owner._id,
      assignerId: assigner?._id ?? null,
      ownerId: t.owner._id,
      collaboratorIds: (t.collab ?? []).map((u) => u._id),
      handlerId: null,
      formerHandlerIds: [],
      collaboratorDone: [],
      forwardedById: null,
      startDate: d(t.start),
      dueDate: d(t.due),
      originalDueDate: t.originalDue !== undefined ? d(t.originalDue) : d(t.due),
      extensionCount: t.extensions ?? 0,
      extensionRequest: t.extDue
        ? { dueDate: d(t.extDue), reason: t.extReason, byId: t.owner._id, at: at(-1, 14) }
        : null,
      assignedAt: t.k === 'review' ? null : assignedAt,
      progress,
      parts: (t.parts ?? []).map((p) => ({
        _id: new ObjectId(),
        title: p.title,
        weight: p.weight,
        progress: p.progress,
        output: p.output,
        dueDate: d(p.due),
        confirmedById: p.confirmed ? (assigner?._id ?? H._id) : null,
        confirmedAt: p.confirmed ? at(p.due, 16) : null,
      })),
      status,
      workState,
      waiting: t.waiting ? { note: t.waiting, byId: t.owner._id, since: at(-2, 10) } : null,
      reportedDone: false,
      result: t.k.startsWith('done') || t.k === 'confirm' ? `Đã hoàn thành: ${t.output ?? 'sản phẩm'} đã nộp.` : '',
      attachments: [],
      resultAttachments: [],
      reportedAt: t.k.startsWith('done') ? at(t.doneAt, 15) : t.k === 'confirm' ? at(-1, 15) : null,
      review:
        t.k === 'confirm'
          ? { kind: 'COMPLETION', stage: t.stage, deputyId: t.stage === 'DEPUTY' ? (sup?._id ?? null) : null, since: at(-1, 15) }
          : t.k === 'review'
            ? { kind: 'SUBMISSION', stage: 'DEPUTY', deputyId: sup?._id ?? null, since: at(-1, 9) }
            : null,
      proposal: null,
      lastReturn: null,
      approvedById: null,
      completedAt: t.k.startsWith('done') ? at(t.doneAt + 1, 10) : null,
      confirmedById: t.k.startsWith('done') ? H._id : null,
      evaluation: t.eval ?? null,
      cancellation: null,
      createdAt: assignedAt,
      updatedAt: at(t.k.startsWith('done') ? t.doneAt + 1 : -1, 10),
      __v: 0,
    };
    taskDocs.push(doc);
    created.tasks.push(_id);

    const actor = assigner ?? t.owner;
    histories.push({ taskId: _id, actorId: actor._id, actorName: name(actor), action: t.k === 'review' ? 'SUBMITTED' : 'CREATED', note: '', changes: [], attachments: [], at: assignedAt });
    if (progress > 0 && progress < 100) {
      histories.push({ taskId: _id, actorId: t.owner._id, actorName: name(t.owner), action: 'PROGRESS', note: `Tiến độ: ${progress}%`, changes: [{ field: 'progress', from: '0%', to: `${progress}%` }], attachments: [], at: at(-2, 11) });
    }
    if (t.waiting) {
      histories.push({ taskId: _id, actorId: t.owner._id, actorName: name(t.owner), action: 'WAITING', note: t.waiting, changes: [], attachments: [], at: at(-2, 10) });
    }
    if (t.extDue) {
      histories.push({ taskId: _id, actorId: t.owner._id, actorName: name(t.owner), action: 'EXTENSION_REQUESTED', note: `Hạn mới: ${d(t.extDue).split('-').reverse().join('/')}\nLý do: ${t.extReason}`, changes: [], attachments: [], at: at(-1, 14) });
    }
    if (t.k.startsWith('done') || t.k === 'confirm') {
      histories.push({ taskId: _id, actorId: t.owner._id, actorName: name(t.owner), action: 'REPORTED', note: doc.result, changes: [], attachments: [], at: doc.reportedAt });
    }
    if (t.k.startsWith('done')) {
      histories.push({ taskId: _id, actorId: H._id, actorName: name(H), action: 'APPROVED', note: '', changes: [], attachments: [], at: doc.completedAt });
    }
  });
  await db.collection('tasks').insertMany(taskDocs);
  await db.collection('task_histories').insertMany(histories);
  const T = (content) => taskDocs.find((x) => x.content === content)._id;
  console.log(`Đã thêm ${taskDocs.length} nhiệm vụ.`);

  // ---------------------------------------------------------------- kế hoạch
  const plans = db.collection('plans');
  const log = (u, action, note = '', when = at(-20)) => ({ at: when, actorId: u._id, actorName: name(u), action, note });

  /** Lấy kế hoạch có sẵn của kỳ, chưa có thì tạo (ghi vào manifest). */
  async function planOf(level, period, start, end, title, status, issuedDaysAgo) {
    const code =
      level === 'YEAR' ? `KH-${YEAR}` : level === 'QUARTER' ? `KH-${YEAR}-Q${period}` : level === 'MONTH' ? `KH-${YEAR}-T${pad(period)}` : `KH-${YEAR}-W${pad(period)}`;
    const existing = await plans.findOne({ departmentId: dept._id, level, year: YEAR, period });
    if (existing) return { plan: existing, isNew: false };
    const plan = {
      _id: new ObjectId(),
      departmentId: dept._id,
      level,
      year: YEAR,
      period,
      code,
      title,
      basis: level === 'YEAR' ? 'Chỉ thị công tác năm của cấp trên; Nghị quyết lãnh đạo đơn vị' : '',
      startDate: start,
      endDate: end,
      status,
      createdById: H._id,
      issuedById: status === 'ISSUED' ? H._id : null,
      issuedAt: status === 'ISSUED' ? at(-issuedDaysAgo) : null,
      itemSeq: 0,
      items: [],
      log: [log(H, 'CREATED', '', at(-issuedDaysAgo - 2)), ...(status === 'ISSUED' ? [log(H, 'ISSUED', '', at(-issuedDaysAgo))] : [])],
      createdAt: at(-issuedDaysAgo - 2),
      updatedAt: at(-1),
      __v: 0,
    };
    await plans.insertOne(plan);
    created.plans.push(plan._id);
    return { plan, isNew: true };
  }

  /** Thêm nội dung vào kế hoạch (mã nối tiếp itemSeq). */
  async function addItems(planWrap, rows, actor = H) {
    const { plan } = planWrap;
    const fresh = await plans.findOneAndUpdate({ _id: plan._id }, { $inc: { itemSeq: rows.length } }, { returnDocument: 'after' });
    const last = (fresh?.itemSeq ?? fresh?.value?.itemSeq) || rows.length;
    const items = rows.map((r, i) => {
      const code = `${plan.code}.${pad(last - rows.length + i + 1)}`;
      return {
        _id: new ObjectId(),
        code,
        rootCode: r.source?.rootCode ?? code,
        title: r.title,
        output: r.output ?? '',
        basis: r.basis ?? '',
        ownerId: r.owner?._id ?? null,
        fieldId: F[r.field] ?? null,
        dueDate: r.due ?? null,
        originalDueDate: r.originalDue ?? r.due ?? null,
        weight: r.weight ?? 1,
        origin: r.origin ?? 'MANUAL',
        sourcePlanId: r.source?.planId ?? null,
        sourceItemId: r.source?._id ?? null,
        taskIds: r.tasks ?? [],
        note: r.note ?? '',
        createdAt: at(-10),
      };
    });
    await plans.updateOne(
      { _id: plan._id },
      {
        $push: {
          items: { $each: items },
          log: { $each: [log(actor, 'ITEM_ADDED', `${items.length} nội dung (dữ liệu demo)`, at(-5))] },
        },
      },
    );
    if (!planWrap.isNew) created.planItems.push({ planId: plan._id, itemIds: items.map((x) => x._id) });
    return items.map((it) => ({ ...it, planId: plan._id }));
  }

  // Năm
  const year = await planOf('YEAR', 0, `${YEAR}-01-01`, `${YEAR}-12-31`, `Kế hoạch công tác năm ${YEAR}`, 'ISSUED', 340);
  const Y = await addItems(year, [
    { title: 'Xây dựng và tổ chức thực hiện kế hoạch công tác các kỳ', field: 'KH', owner: P1, due: `${YEAR}-12-31`, weight: 3, output: 'Kế hoạch năm / quý / tháng', tasks: [T('Tổng hợp báo cáo kết quả thực hiện nhiệm vụ quý III')] },
    { title: 'Lập, theo dõi dự toán và thanh quyết toán ngân sách', field: 'NS', owner: P1, due: `${YEAR}-12-31`, weight: 3, output: 'Dự toán, báo cáo quyết toán', origin: 'UPPER', basis: 'Hướng dẫn công tác tài chính năm của cấp trên', tasks: [T('Xây dựng dự toán ngân sách năm sau (dự thảo lần 1)')] },
    { title: 'Tổ chức mua sắm tập trung theo kế hoạch được duyệt', field: 'MS', owner: T2, due: `${YEAR}-11-30`, weight: 2, output: 'Hợp đồng, biên bản nghiệm thu', tasks: [T('Rà soát danh mục mua sắm tập trung quý IV')] },
    { title: 'Bảo đảm an toàn vệ sinh lao động, phòng cháy chữa cháy', field: 'AT', owner: T3, due: `${YEAR}-12-31`, weight: 2, output: 'Biên bản kiểm tra, phương án', tasks: [T('Tổ chức huấn luyện PCCC cho lực lượng tại chỗ')] },
    { title: 'Thực hiện Cuộc vận động 50 và phong trào thi đua', field: 'CVD50', owner: T2, due: `${YEAR}-12-15`, weight: 2, output: 'Báo cáo sơ kết, tổng kết', tasks: [T('Báo cáo sơ kết Cuộc vận động 50 sáu tháng')] },
    { title: 'Quản lý, khai thác xe máy và phương tiện vận tải', field: 'XM', owner: T3, due: `${YEAR}-12-31`, weight: 1, output: 'Sổ theo dõi xe', tasks: [T('Kiểm tra kỹ thuật xe ô tô trước mùa mưa bão')] },
    { title: 'Nghiên cứu đề tài "Số hoá quản lý kế hoạch"', field: 'DT', owner: T1, due: `${YEAR + 1}-01-20`, weight: 2, output: 'Báo cáo đề tài' },
    { title: 'Công tác văn thư, lưu trữ hồ sơ kế hoạch', field: 'VB', owner: T1, due: `${YEAR}-12-31`, weight: 1, output: 'Hồ sơ lưu trữ', tasks: [T('Cập nhật sổ theo dõi văn bản đi / đến tháng 10')] },
  ]);
  console.log(`Kế hoạch năm ${year.plan.code}: thêm ${Y.length} nội dung${year.isNew ? '' : ' (vào kế hoạch có sẵn)'}.`);

  // Quý hiện tại
  const m = Number(TODAY.slice(5, 7));
  const q = Math.ceil(m / 3);
  const qStart = `${YEAR}-${pad((q - 1) * 3 + 1)}-01`;
  const qEnd = ymd(Date.UTC(YEAR, q * 3, 0));
  const quarter = await planOf('QUARTER', q, qStart, qEnd, `Kế hoạch công tác quý ${['', 'I', 'II', 'III', 'IV'][q]}/${YEAR}`, 'ISSUED', 70);
  const inherit = (src, extra) => ({ title: src.title, field: Object.keys(F).find((k) => String(F[k]) === String(src.fieldId)), owner: users.find((u) => String(u._id) === String(src.ownerId)), output: src.output, weight: src.weight, origin: 'INHERITED', source: src, ...extra });
  const Q = await addItems(quarter, [
    inherit(Y[0], { due: qEnd, title: 'Xây dựng kế hoạch công tác năm sau; tổng kết năm', tasks: [T('Xây dựng kế hoạch công tác năm sau của Ban')] }),
    inherit(Y[1], { due: d(20), title: 'Lập dự toán năm sau; đối chiếu quyết toán', tasks: [T('Tổng hợp nhu cầu kinh phí huấn luyện năm sau'), T('Đối chiếu số liệu quyết toán với phòng Tài chính')] }),
    inherit(Y[2], { due: d(-11), tasks: [T('Cập nhật danh sách đề xuất mua sắm bổ sung')] }),
    inherit(Y[3], { due: d(9), tasks: [T('Lập kế hoạch kiểm tra an toàn kho xăng dầu'), T('Xây dựng phương án PCCC khu nhà làm việc')] }),
    inherit(Y[5], { due: d(-4), tasks: [T('Báo cáo tình hình sử dụng xe tháng 11')] }),
    inherit(Y[6], { due: qEnd, tasks: [T('Theo dõi tiến độ đề tài "Số hoá quản lý kế hoạch"')] }),
    { title: 'Tổ chức hội thi tìm hiểu pháp luật cuối năm', field: 'HT', owner: T3, due: d(12), output: 'Kết quả hội thi', weight: 1, origin: 'UPPER', basis: 'Công văn số 125/CV-TM ngày 02/10 của cấp trên', tasks: [T('Chuẩn bị nội dung hội thi tìm hiểu pháp luật')] },
    { title: 'Khắc phục tồn tại sau đợt kiểm tra của trên', field: 'KP', owner: T1, due: d(4), output: 'Báo cáo khắc phục', weight: 2, origin: 'UPPER', basis: 'Kết luận kiểm tra số 47/KL ngày 15/10', tasks: [T('Hoàn thiện hồ sơ khắc phục sau kiểm tra của trên')] },
    { title: 'Tổng kết công tác huấn luyện năm', field: 'HL', owner: P1, due: d(2), output: 'Báo cáo tổng kết', weight: 2, tasks: [T('Tổng kết công tác huấn luyện năm')] },
  ]);
  console.log(`Kế hoạch quý ${quarter.plan.code}: thêm ${Q.length} nội dung.`);

  // ------------------------------------------- lịch sử: các quý / tháng / tuần đã qua
  // Mỗi nội dung tuần gắn một nhiệm vụ ĐÃ HOÀN THÀNH (vài việc trễ hạn) để
  // tiến độ dồn ngược lên tháng, quý như dữ liệu thật.
  let seedN = 20261210;
  const rand = () => (seedN = (seedN * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const atYmd = (day, h = 9) => new Date(utc(day) + (h - 7) * 3_600_000);
  const addDays = (day, n) => ymd(utc(day) + n * DAY);
  const daysAgo = (day) => Math.max(1, Math.round((utc(TODAY) - utc(day)) / DAY));
  const fieldCodeOf = (id) => Object.keys(F).find((k) => String(F[k]) === String(id));
  const userOf = (id) => users.find((u) => String(u._id) === String(id)) ?? T1;
  const extraTasks = [];
  const extraHist = [];

  async function doneTask({ content, field, owner, start, due, output = '' }) {
    const [num] = await reserve('task_counters', counterKey, 1);
    const _id = new ObjectId();
    const assigner = owner === P1 || owner === P2 || owner === H ? H : (supervisorOf(owner) ?? H);
    const late = rand() < 0.12;
    const reported = late ? addDays(due, 1 + Math.floor(rand() * 3)) : addDays(due, -Math.floor(rand() * 2));
    const done = addDays(reported, 1);
    const evaluation = late ? 'COMPLETED' : pick(['EXCELLENT', 'GOOD', 'GOOD', 'COMPLETED']);
    extraTasks.push({
      _id,
      code: `${counterKey}-${String(num).padStart(3, '0')}`,
      departmentId: dept._id,
      source: 'ASSIGNED',
      content,
      basis: 'Kế hoạch công tác của Ban',
      fieldId: F[field] ?? null,
      output,
      type: 'REGULAR',
      priority: pick(['NORMAL', 'NORMAL', 'HIGH']),
      createdById: assigner._id,
      assignerId: assigner._id,
      ownerId: owner._id,
      collaboratorIds: [],
      handlerId: null,
      formerHandlerIds: [],
      collaboratorDone: [],
      forwardedById: null,
      startDate: start,
      dueDate: due,
      originalDueDate: due,
      extensionCount: 0,
      extensionRequest: null,
      assignedAt: atYmd(start, 8),
      progress: 100,
      parts: [],
      status: 'COMPLETED',
      workState: null,
      waiting: null,
      reportedDone: false,
      result: 'Đã hoàn thành theo kế hoạch.',
      attachments: [],
      resultAttachments: [],
      reportedAt: atYmd(reported, 15),
      review: null,
      proposal: null,
      lastReturn: null,
      approvedById: null,
      completedAt: atYmd(done, 10),
      confirmedById: H._id,
      evaluation,
      cancellation: null,
      createdAt: atYmd(start, 8),
      updatedAt: atYmd(done, 10),
      __v: 0,
    });
    extraHist.push(
      { taskId: _id, actorId: assigner._id, actorName: name(assigner), action: 'CREATED', note: '', changes: [], attachments: [], at: atYmd(start, 8) },
      { taskId: _id, actorId: owner._id, actorName: name(owner), action: 'REPORTED', note: 'Đã hoàn thành theo kế hoạch.', changes: [], attachments: [], at: atYmd(reported, 15) },
      { taskId: _id, actorId: H._id, actorName: name(H), action: 'APPROVED', note: '', changes: [], attachments: [], at: atYmd(done, 10) },
    );
    created.tasks.push(_id);
    return _id;
  }

  /** Việc phát sinh hằng tuần (đưa vào kế hoạch tuần dạng "nhiệm vụ"). */
  const ROUTINE = [
    { title: 'Tổng hợp báo cáo tuần, chuẩn bị giao ban', field: 'KH', owner: T1 },
    { title: 'Cập nhật sổ theo dõi văn bản đi / đến', field: 'VB', owner: T1 },
    { title: 'Theo dõi tình hình sử dụng kinh phí', field: 'NS', owner: T2 },
    { title: 'Kiểm tra xe, phương tiện định kỳ', field: 'XM', owner: T3 },
    { title: 'Kiểm tra an toàn PCCC khu làm việc', field: 'AT', owner: T3 },
    { title: 'Rà soát đề xuất mua sắm của các phòng', field: 'MS', owner: T2 },
    { title: 'Phối hợp tổng hợp số liệu với các phòng', field: 'PH', owner: P2 },
    { title: 'Kiểm tra sắp xếp kho trạm', field: 'KT', owner: T2 },
    { title: 'Bồi dưỡng nghiệp vụ cho trợ lý', field: 'HL', owner: P1 },
    { title: 'Theo dõi phong trào thi đua, CVĐ50', field: 'CVD50', owner: T2 },
  ];
  const ROMAN = ['', 'I', 'II', 'III', 'IV'];
  const monthEnd = (mo) => ymd(Date.UTC(YEAR, mo, 0));

  // Quý đã qua (quý có sẵn thì thêm nội dung vào).
  const quarterItems = { [q]: Q };
  const YEAR_PICKS = [[0, 1, 3, 7], [0, 2, 4, 5], [0, 1, 3, 6]];
  for (let qi = 1; qi < q; qi++) {
    const s = `${YEAR}-${pad((qi - 1) * 3 + 1)}-01`;
    const e = monthEnd(qi * 3);
    const wrap = await planOf('QUARTER', qi, s, e, `Kế hoạch công tác quý ${ROMAN[qi]}/${YEAR}`, 'ISSUED', daysAgo(s) + 3);
    quarterItems[qi] = await addItems(wrap, YEAR_PICKS[(qi - 1) % 3].map((i) => inherit(Y[i], { due: e })));
    console.log(`Kế hoạch quý ${wrap.plan.code}: thêm ${quarterItems[qi].length} nội dung.`);
  }

  // Tháng đã qua: kế thừa 3 nội dung của quý + 1 việc riêng có nhiệm vụ.
  const monthItems = {};
  for (let mo = 1; mo <= m - 2; mo++) {
    const s = `${YEAR}-${pad(mo)}-01`;
    const e = monthEnd(mo);
    const parent = quarterItems[Math.ceil(mo / 3)];
    const wrap = await planOf('MONTH', mo, s, e, `Kế hoạch công tác tháng ${mo}/${YEAR}`, 'ISSUED', daysAgo(s) + 2);
    const own = ROUTINE[(mo * 3) % ROUTINE.length];
    const ownTask = await doneTask({ content: `${own.title} tháng ${mo}`, field: own.field, owner: own.owner, start: s, due: addDays(e, -3) });
    monthItems[mo] = await addItems(wrap, [
      ...[0, 1, 2].map((k) => inherit(parent[(mo + k) % parent.length], { due: e })),
      { title: `${own.title} tháng ${mo}`, field: own.field, owner: own.owner, due: addDays(e, -3), weight: 1, tasks: [ownTask] },
    ]);
  }
  if (m > 2) console.log(`Kế hoạch tháng 1–${m - 2}: mỗi tháng 4 nội dung.`);

  /** Kế hoạch các tuần đã qua thuộc tháng `months` (tuần thuộc tháng chứa thứ Năm). */
  async function pastWeeks(months) {
    let count = 0;
    for (let w = 1; w <= wkNow.week - 2; w++) {
      const r = weekRange(YEAR, w);
      const mo = Number(addDays(r.start, 3).slice(5, 7));
      if (!months.includes(mo) || !monthItems[mo]) continue;
      const wrap = await planOf('WEEK', w, r.start, r.end, `Kế hoạch công tác tuần ${w}/${YEAR}`, 'ISSUED', daysAgo(r.start) + 1);
      const friday = addDays(r.start, 4);
      const parent = monthItems[mo].filter((it) => it.origin === 'INHERITED' || !it.taskIds.length);
      const rows = [];
      for (const k of [0, 1]) {
        const src = parent[(w + k) % parent.length];
        const owner = userOf(src.ownerId);
        const due = addDays(r.start, 2 + k * 2);
        const task = await doneTask({ content: `${src.title} - phần việc tuần ${w}`, field: fieldCodeOf(src.fieldId), owner, start: r.start, due, output: src.output });
        rows.push(inherit(src, { due, tasks: [task], weight: 2 }));
      }
      const job = ROUTINE[w % ROUTINE.length];
      const jobTask = await doneTask({ content: `${job.title} (tuần ${w})`, field: job.field, owner: job.owner, start: r.start, due: friday });
      rows.push({ title: job.title, field: job.field, owner: job.owner, due: friday, weight: 1, origin: 'TASK', tasks: [jobTask] });
      await addItems(wrap, rows);
      count++;
    }
    return count;
  }
  const wkNow = isoWeekOf(TODAY);
  if (wkNow.year === YEAR) {
    const n = await pastWeeks(Array.from({ length: Math.max(0, m - 2) }, (_, i) => i + 1));
    if (n) console.log(`Kế hoạch tuần đã qua (tháng 1–${m - 2}): ${n} tuần.`);
  }

  // Tháng trước + tháng này (tháng trước có việc tồn chuyển sang)
  const monthRange = (mm) => ({ start: `${YEAR}-${pad(mm)}-01`, end: ymd(Date.UTC(YEAR, mm, 0)) });
  let carriedFrom = null;
  if (m > 1 && Math.ceil((m - 1) / 3) === q) {
    const r = monthRange(m - 1);
    const prev = await planOf('MONTH', m - 1, r.start, r.end, `Kế hoạch công tác tháng ${m - 1}/${YEAR}`, 'ISSUED', 42);
    const PM = await addItems(prev, [
      inherit(Q[2], { due: d(-11), tasks: [T('Cập nhật danh sách đề xuất mua sắm bổ sung')] }),
      inherit(Q[4], { due: d(-14), title: 'Báo cáo sử dụng xe, kiểm tra kỹ thuật phương tiện', tasks: [T('Kiểm tra kỹ thuật xe ô tô trước mùa mưa bão')] }),
      { title: 'Lưu trữ hồ sơ kế hoạch quý III', field: 'VB', owner: T1, due: d(-16), weight: 1, output: 'Mục lục hồ sơ', tasks: [T('Lưu trữ hồ sơ kế hoạch quý III vào kho lưu trữ')] },
      { title: 'Rà soát danh mục mua sắm tập trung quý IV', field: 'MS', owner: T2, due: d(-20), weight: 1, tasks: [T('Rà soát danh mục mua sắm tập trung quý IV')] },
    ]);
    carriedFrom = PM[2];
    console.log(`Kế hoạch tháng ${prev.plan.code}: thêm ${PM.length} nội dung.`);
    monthItems[m - 1] = PM;
    if (wkNow.year === YEAR) {
      const n = await pastWeeks([m - 1]);
      if (n) console.log(`Kế hoạch tuần đã qua (tháng ${m - 1}): ${n} tuần.`);
    }
  }
  const mr = monthRange(m);
  const month = await planOf('MONTH', m, mr.start, mr.end, `Kế hoạch công tác tháng ${m}/${YEAR}`, 'ISSUED', 9);
  const M = await addItems(month, [
    inherit(Q[0], { due: d(15), tasks: [T('Xây dựng kế hoạch công tác năm sau của Ban')] }),
    inherit(Q[1], { due: d(6), tasks: [T('Tổng hợp nhu cầu kinh phí huấn luyện năm sau'), T('Đối chiếu số liệu quyết toán với phòng Tài chính')] }),
    inherit(Q[3], { due: d(9), tasks: [T('Lập kế hoạch kiểm tra an toàn kho xăng dầu'), T('Xây dựng phương án PCCC khu nhà làm việc')] }),
    inherit(Q[6], { due: d(12), tasks: [T('Chuẩn bị nội dung hội thi tìm hiểu pháp luật')] }),
    inherit(Q[7], { due: d(4), tasks: [T('Hoàn thiện hồ sơ khắc phục sau kiểm tra của trên')] }),
    inherit(Q[8], { due: d(2), tasks: [T('Tổng kết công tác huấn luyện năm')] }),
    ...(carriedFrom
      ? [{ title: carriedFrom.title, field: 'VB', owner: T1, due: d(-9), originalDue: carriedFrom.originalDueDate, weight: 1, output: carriedFrom.output, origin: 'CARRIED', source: carriedFrom, note: `Tồn từ ${carriedFrom.code}` }]
      : []),
    { title: 'Rà soát hồ sơ thanh lý tài sản kho K2', field: 'KT', owner: T2, due: d(3), weight: 1, origin: 'TASK', tasks: [T('Rà soát hồ sơ thanh lý tài sản kho K2')] },
    { title: 'Tổng hợp báo cáo tháng 12', field: 'KH', owner: T1, due: d(18), weight: 1, output: 'Báo cáo tháng', tasks: [T('Tổng hợp báo cáo tháng 12')] },
    { title: 'Tập huấn nghiệp vụ kế hoạch cho trợ lý mới', field: 'HL', owner: T2, due: d(25), weight: 1, output: 'Tài liệu tập huấn' },
  ]);
  console.log(`Kế hoạch tháng ${month.plan.code}: thêm ${M.length} nội dung.`);

  // Tuần trước, tuần này (tuần sau để trống - ô "lập kế hoạch")
  const wk = isoWeekOf(TODAY);
  const weekPlan = async (w, status, issued) => {
    const r = weekRange(wk.year, w);
    return planOf('WEEK', w, r.start, r.end, `Kế hoạch công tác tuần ${w}/${wk.year}`, status, issued);
  };
  if (wk.year === YEAR && wk.week > 1) {
    const prevW = await weekPlan(wk.week - 1, 'ISSUED', 10);
    const PW = await addItems(prevW, [
      inherit(M[1], { due: d(-4), title: 'Tổng hợp nhu cầu kinh phí (bước 1: thu thập)', weight: 2 }),
      inherit(M[4], { due: d(-5), title: 'Khắc phục tồn tại: rà soát danh mục', weight: 1 }),
      { title: 'Báo cáo tình hình sử dụng xe tháng 11', field: 'XM', owner: T3, due: d(-4), weight: 1, origin: 'TASK', tasks: [T('Báo cáo tình hình sử dụng xe tháng 11')] },
    ]);
    console.log(`Kế hoạch tuần ${prevW.plan.code}: thêm ${PW.length} nội dung.`);
  }
  if (wk.year === YEAR) {
    const thisW = await weekPlan(wk.week, 'DRAFT', 3);
    const W = await addItems(thisW, [
      inherit(M[0], { due: d(5), title: 'Hoàn thành dự thảo kế hoạch năm sau', weight: 3, tasks: [T('Xây dựng kế hoạch công tác năm sau của Ban')] }),
      inherit(M[5], { due: d(2), tasks: [T('Tổng kết công tác huấn luyện năm')] }),
      inherit(M[4], { due: d(4), tasks: [T('Hoàn thiện hồ sơ khắc phục sau kiểm tra của trên')] }),
      { title: 'Rà soát hồ sơ thanh lý kho K2', field: 'KT', owner: T2, due: d(3), weight: 1, tasks: [T('Rà soát hồ sơ thanh lý tài sản kho K2')] },
      { title: 'Báo cáo kết quả kiểm tra kho trạm đợt 2', field: 'KT', owner: T3, due: d(1), weight: 1, origin: 'TASK', tasks: [T('Báo cáo kết quả kiểm tra kho trạm đợt 2')] },
    ]);
    console.log(`Kế hoạch tuần ${thisW.plan.code} (bản nháp): thêm ${W.length} nội dung.`);

    // Tuần tới: bản nháp, nội dung lấy từ tháng, chưa giao nhiệm vụ.
    for (const [w, picks] of [[wk.week + 1, [0, 3, 8]], [wk.week + 2, [0, 6]]]) {
      const r = weekRange(YEAR, w);
      if (r.start.slice(0, 4) !== String(YEAR) && addDays(r.start, 3).slice(0, 4) !== String(YEAR)) continue;
      const wrap = await weekPlan(w, 'DRAFT', 1);
      const rows = picks.filter((i) => M[i]).map((i) => inherit(M[i], { due: addDays(r.start, 3), tasks: [] }));
      await addItems(wrap, rows);
      console.log(`Kế hoạch tuần ${wrap.plan.code} (bản nháp): thêm ${rows.length} nội dung.`);
    }
  }

  if (extraTasks.length) {
    await db.collection('tasks').insertMany(extraTasks);
    await db.collection('task_histories').insertMany(extraHist);
    console.log(`Đã thêm ${extraTasks.length} nhiệm vụ đã hoàn thành cho các kỳ đã qua.`);
  }

  // ---------------------------------------------------------------- hồ sơ
  const KIND = {
    TRAINING: 'HL', CONTEST: 'HT', SAFETY: 'AT', CVD50: 'VD', VEHICLE: 'XM', DEPOT: 'KT', RESEARCH: 'DT', REMEDIATION: 'KP',
  };
  const KIND_FIELD = {
    TRAINING: 'HL', CONTEST: 'HT', SAFETY: 'AT', CVD50: 'CVD50', VEHICLE: 'XM', DEPOT: 'KT', RESEARCH: 'DT', REMEDIATION: 'KP',
  };
  const ms = (title, due, done, note = '') => ({ title, due, done, note });
  const ck = (title, result, extra = {}) => ({ title, result, ...extra });
  const DOSSIERS = [
    { kind: 'TRAINING', title: 'Huấn luyện nghiệp vụ kế hoạch năm cho trợ lý', owner: T2, start: -60, end: 20, attrs: { target: 'Trợ lý các phòng', headcount: '24', location: 'Hội trường A', hours: '40' },
      milestones: [ms('Phê duyệt kế hoạch huấn luyện', -55, true), ms('Huấn luyện đợt 1', -30, true), ms('Huấn luyện đợt 2', 5, false), ms('Kiểm tra, đánh giá kết quả', 18, false)],
      checks: [ck('Lý thuyết nghiệp vụ kế hoạch', 'PASS', { note: '22/24 đạt khá trở lên' }), ck('Thực hành lập kế hoạch tháng', 'PENDING')], tasks: ['Chuẩn bị tài liệu tập huấn nghiệp vụ kế hoạch'] },
    { kind: 'TRAINING', title: 'Huấn luyện PCCC cho lực lượng tại chỗ', owner: T3, start: -35, end: -14, status: 'CLOSED', conclusion: 'Hoàn thành đúng kế hoạch, 100% quân số tham gia đạt yêu cầu.', attrs: { target: 'Lực lượng PCCC tại chỗ', headcount: '15', location: 'Sân tập', hours: '8' },
      milestones: [ms('Lập kế hoạch', -33, true), ms('Tổ chức huấn luyện', -16, true)], checks: [ck('Thao tác sử dụng bình chữa cháy', 'PASS'), ck('Xử lý tình huống giả định', 'PASS')], tasks: ['Tổ chức huấn luyện PCCC cho lực lượng tại chỗ'] },
    { kind: 'CONTEST', title: 'Hội thi tìm hiểu pháp luật cuối năm', owner: T3, start: -10, end: 12, attrs: { level: 'Đơn vị', organizer: 'Ban Tham mưu Kế hoạch' },
      milestones: [ms('Ban hành thể lệ', -5, true), ms('Hoàn thành bộ câu hỏi', 3, false), ms('Tổ chức thi', 12, false)], checks: [ck('Bộ câu hỏi được thẩm định', 'PENDING')], tasks: ['Chuẩn bị nội dung hội thi tìm hiểu pháp luật'] },
    { kind: 'CONTEST', title: 'Kiểm tra công tác kế hoạch của cấp trên', owner: P1, start: -50, end: -40, attrs: { level: 'Trên giao', organizer: 'Phòng Kế hoạch cấp trên', ranking: 'Khá' },
      milestones: [ms('Chuẩn bị hồ sơ', -45, true), ms('Đón đoàn kiểm tra', -40, true)], checks: [ck('Hồ sơ kế hoạch năm', 'PASS'), ck('Sổ theo dõi nhiệm vụ', 'FAIL', { remedy: 'Cập nhật đầy đủ cột kết quả', remedyDue: -10, fixed: -12 }), ck('Báo cáo định kỳ đúng hạn', 'FAIL', { remedy: 'Lập lịch nhắc báo cáo', remedyDue: 7 })] },
    { kind: 'SAFETY', title: 'Kiểm tra an toàn PCCC khu nhà làm việc', owner: T1, start: -20, end: 15, attrs: { area: 'PCCC', site: 'Khu nhà làm việc A, B', plan: 'Phương án số 12/PA', nextInspection: d(4) },
      milestones: [ms('Lập kế hoạch kiểm tra', -18, true), ms('Kiểm tra thực tế', -6, true), ms('Hoàn thành khắc phục', 15, false)],
      checks: [ck('Bình chữa cháy còn hạn', 'FAIL', { remedy: 'Nạp lại 6 bình hết hạn', remedyDue: -2 }), ck('Lối thoát hiểm thông thoáng', 'PASS'), ck('Hệ thống báo cháy hoạt động', 'FAIL', { remedy: 'Thay đầu báo khói tầng 2', remedyDue: 10 }), ck('Nội quy, tiêu lệnh PCCC', 'PASS')], tasks: ['Xây dựng phương án PCCC khu nhà làm việc'] },
    { kind: 'SAFETY', title: 'An toàn vệ sinh lao động kho xăng dầu', owner: T3, start: 0, end: 30, attrs: { area: 'Cả hai', site: 'Kho xăng dầu K1', nextInspection: d(25) },
      milestones: [ms('Lập kế hoạch kiểm tra', 9, false), ms('Kiểm tra', 20, false)], checks: [], tasks: ['Lập kế hoạch kiểm tra an toàn kho xăng dầu'] },
    { kind: 'CVD50', title: 'Cuộc vận động 50 năm ' + YEAR, owner: T2, start: -340, end: 20, attrs: { unit: 'Ban Tham mưu Kế hoạch', period: String(YEAR) },
      milestones: [ms('Đăng ký thi đua', -330, true), ms('Sơ kết 6 tháng', -52, true), ms('Tổng kết năm', 20, false)],
      checks: [ck('Tiêu chí 1: Hoàn thành nhiệm vụ được giao', 'PASS'), ck('Tiêu chí 2: Chấp hành kỷ luật', 'PASS'), ck('Tiêu chí 3: Xây dựng nề nếp chính quy', 'PENDING')], tasks: ['Báo cáo sơ kết Cuộc vận động 50 sáu tháng'] },
    { kind: 'VEHICLE', title: 'Xe ô tô chỉ huy 7 chỗ', owner: T3, attrs: { plate: '29A-123.45', model: 'Toyota Fortuner', driver: 'Thượng sĩ Nguyễn Văn Bình', inspectionDue: d(-3), insuranceDue: d(40), maintenanceDue: d(6) },
      milestones: [ms('Bảo dưỡng định kỳ 10.000 km', 6, false)], checks: [ck('Hệ thống phanh', 'PASS'), ck('Lốp dự phòng', 'FAIL', { remedy: 'Thay lốp dự phòng', remedyDue: 5 })], tasks: ['Báo cáo tình hình sử dụng xe tháng 11'] },
    { kind: 'VEHICLE', title: 'Xe tải 2,5 tấn chở hàng', owner: T3, attrs: { plate: '29C-678.90', model: 'Hyundai HD72', driver: 'Trung sĩ Lê Văn Hải', inspectionDue: d(60), insuranceDue: d(5), maintenanceDue: d(30) },
      milestones: [], checks: [ck('Kiểm tra kỹ thuật trước mùa mưa bão', 'PASS', { note: 'Đạt' })], tasks: ['Kiểm tra kỹ thuật xe ô tô trước mùa mưa bão'] },
    { kind: 'DEPOT', title: 'Kho vật tư K2', owner: T2, attrs: { location: 'Khu hậu cần, dãy B', keeper: 'Đại úy Trần Văn Long', nextStocktake: d(21) },
      milestones: [ms('Kiểm kê quý', -70, true), ms('Rà soát hồ sơ thanh lý', 3, false), ms('Kiểm kê cuối năm', 21, false)],
      checks: [ck('Sắp xếp vật tư theo quy định', 'PASS'), ck('Sổ sách xuất nhập', 'FAIL', { remedy: 'Bổ sung chứng từ xuất kho tháng 9', remedyDue: -5 })], tasks: ['Rà soát hồ sơ thanh lý tài sản kho K2', 'Báo cáo kết quả kiểm tra kho trạm đợt 2'] },
    { kind: 'DEPOT', title: 'Trạm xăng dầu nội bộ', owner: T3, attrs: { location: 'Cổng sau', keeper: 'Thiếu úy Phạm Văn Toàn', nextStocktake: d(50) },
      milestones: [ms('Kiểm tra an toàn trạm', 9, false)], checks: [] },
    { kind: 'RESEARCH', title: 'Đề tài: Số hoá quản lý kế hoạch, nhiệm vụ', owner: T1, start: -200, end: 41, attrs: { type: 'Đề tài', level: 'Cơ sở', leader: 'Thiếu tá Phạm Minh Đức', budget: '45000000' },
      milestones: [ms('Duyệt đề cương', -190, true), ms('Khảo sát quy trình', -120, true), ms('Xây dựng mẫu biểu', 10, false), ms('Chạy thử', 30, false), ms('Nghiệm thu', 41, false)], checks: [ck('Đề cương được phê duyệt', 'PASS')], tasks: ['Theo dõi tiến độ đề tài "Số hoá quản lý kế hoạch"'] },
    { kind: 'RESEARCH', title: 'Sáng kiến: Bảng theo dõi tiến độ trực quan', owner: T2, start: -150, end: -30, status: 'CLOSED', conclusion: 'Sáng kiến được công nhận cấp cơ sở.', attrs: { type: 'Sáng kiến', level: 'Cơ sở', leader: 'Đại úy Hoàng Thu Trang', acceptance: 'Đạt, công nhận cấp cơ sở' },
      milestones: [ms('Đăng ký sáng kiến', -150, true), ms('Áp dụng thử', -60, true), ms('Hội đồng đánh giá', -30, true)], checks: [] },
    { kind: 'REMEDIATION', title: 'Khắc phục sau kiểm tra công tác hậu cần', owner: T1, start: -55, end: 4, attrs: { docNo: '47/KL', issuer: 'Đoàn kiểm tra cấp trên', issuedDate: d(-56) },
      milestones: [ms('Lập kế hoạch khắc phục', -50, true), ms('Báo cáo kết quả khắc phục', 4, false)],
      checks: [ck('Nhà kho xuống cấp, dột', 'FAIL', { remedy: 'Sửa chữa mái kho', remedyDue: -3 }), ck('Thiếu sổ theo dõi vật tư', 'FAIL', { remedy: 'Lập sổ theo mẫu', remedyDue: -20, fixed: -18 }), ck('Biển báo an toàn chưa đủ', 'FAIL', { remedy: 'Bổ sung biển báo', remedyDue: -10, fixed: -9 })], tasks: ['Hoàn thiện hồ sơ khắc phục sau kiểm tra của trên'] },
  ];
  const byKind = {};
  for (const x of DOSSIERS) byKind[x.kind] = (byKind[x.kind] ?? 0) + 1;
  const dossierCodes = {};
  for (const [kind, count] of Object.entries(byKind)) {
    const prefix = `HS-${KIND[kind]}-${YEAR}`;
    dossierCodes[kind] = (await reserve('counters', `dossier:${String(dept._id)}:${prefix}`, count)).map(
      (n) => `${prefix}-${String(n).padStart(3, '0')}`,
    );
  }
  const dossierDocs = DOSSIERS.map((x) => {
    const _id = new ObjectId();
    created.dossiers.push(_id);
    const creator = [T1, T2, T3].includes(x.owner) ? supervisorOf(x.owner) ?? H : H;
    const closed = x.status === 'CLOSED';
    return {
      _id,
      departmentId: dept._id,
      kind: x.kind,
      code: dossierCodes[x.kind].shift(),
      title: x.title,
      description: '',
      basis: x.kind === 'REMEDIATION' ? 'Kết luận kiểm tra số 47/KL' : 'Kế hoạch công tác năm của Ban',
      fieldId: F[KIND_FIELD[x.kind]] ?? null,
      ownerId: x.owner._id,
      startDate: x.start !== undefined ? d(x.start) : null,
      endDate: x.end !== undefined ? d(x.end) : null,
      status: closed ? 'CLOSED' : 'OPEN',
      conclusion: x.conclusion ?? '',
      attrs: x.attrs ?? {},
      milestones: x.milestones.map((m2) => ({
        _id: new ObjectId(),
        title: m2.title,
        dueDate: d(m2.due),
        doneAt: m2.done ? at(Math.min(m2.due, 0), 16) : null,
        doneById: m2.done ? x.owner._id : null,
        note: m2.note,
      })),
      checks: x.checks.map((c) => ({
        _id: new ObjectId(),
        title: c.title,
        result: c.result,
        note: c.note ?? '',
        remedy: c.remedy ?? '',
        remedyDueDate: c.remedyDue !== undefined ? d(c.remedyDue) : null,
        fixedDate: c.fixed !== undefined ? d(c.fixed) : null,
      })),
      attachments: [],
      taskIds: (x.tasks ?? []).map(T),
      createdById: creator._id,
      closedAt: closed ? at(x.end ?? -1, 17) : null,
      log: [
        { at: at((x.start ?? -30) - 1), actorId: creator._id, actorName: name(creator), action: 'CREATED', note: x.title },
        ...(x.milestones.length ? [{ at: at(-3), actorId: x.owner._id, actorName: name(x.owner), action: 'MILESTONES', note: `${x.milestones.length} mốc` }] : []),
        ...(closed ? [{ at: at(x.end ?? -1, 17), actorId: H._id, actorName: name(H), action: 'CLOSED', note: x.conclusion ?? '' }] : []),
      ],
      createdAt: at((x.start ?? -30) - 1),
      updatedAt: at(-2),
      __v: 0,
    };
  });
  await db.collection('dossiers').insertMany(dossierDocs);
  console.log(`Đã thêm ${dossierDocs.length} hồ sơ chuyên ngành (8 phân hệ).`);

  console.log('\nXong. Đăng nhập truongban / phoban1 / troly1... để xem. Gỡ: node scripts/seed-demo-data.js --clean');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
