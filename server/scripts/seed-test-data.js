/*
  Tạo dữ liệu TEST: đơn vị "Ban Tham mưu Kế hoạch" + 6 tài khoản trong đơn vị
  (1 Trưởng ban, 2 Phó ban, 3 Trợ lý).

  Cách chạy (đứng ở thư mục server):
    node scripts/seed-test-data.js
    node scripts/seed-test-data.js --reset-password   (đặt lại mật khẩu 6 tài khoản test)

  Chạy lại nhiều lần vẫn an toàn: đơn vị / tài khoản đã có (theo mã, theo tên
  đăng nhập) thì bỏ qua, không ghi đè - trừ mật khẩu khi có --reset-password.
  Không chạy khi NODE_ENV=production - mọi tài khoản test dùng chung một mật
  khẩu ai cũng biết.
*/
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const ROOT = path.resolve(__dirname, '..');

/**
 * Mật khẩu chung của mọi tài khoản test (người dùng chọn 2026-12-10). Lưu ý:
 * đây cũng là mật khẩu mặc định khi nhập Excel (DEFAULT_IMPORT_PASSWORD), nên
 * server bắt đổi mật khẩu ở lần đăng nhập đầu.
 */
const TEST_PASSWORD = '123456';
const RESET_PASSWORD = process.argv.includes('--reset-password');

const UNIT = { code: 'TMKH', name: 'Ban Tham mưu Kế hoạch' };

const USERS = [
  // Khách chốt 2026-12-10: Trưởng ban kiêm quản trị hệ thống.
  { username: 'truongban', fullName: 'Nguyễn Văn Hùng', position: 'Trưởng ban', rank: 'Thượng tá', role: 'HEAD', admin: true },
  { username: 'phoban1', fullName: 'Trần Quốc Tuấn', position: 'Phó ban', rank: 'Trung tá', role: 'DEPUTY' },
  { username: 'phoban2', fullName: 'Lê Thị Hạnh', position: 'Phó ban', rank: 'Trung tá', role: 'DEPUTY' },
  { username: 'troly1', fullName: 'Phạm Minh Đức', position: 'Trợ lý', rank: 'Thiếu tá', role: 'ASSISTANT' },
  { username: 'troly2', fullName: 'Hoàng Thu Trang', position: 'Trợ lý', rank: 'Đại úy', role: 'ASSISTANT' },
  { username: 'troly3', fullName: 'Vũ Đức Nam', position: 'Trợ lý', rank: 'Thượng úy', role: 'ASSISTANT' },
];

function readEnv(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

/** Giống Helper.slugify bên server. */
function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function main() {
  const env = { ...readEnv(path.join(ROOT, '.env')), ...process.env };
  if (env.NODE_ENV === 'production') {
    throw new Error('Không tạo dữ liệu test trên môi trường production.');
  }

  const uri =
    `mongodb://${encodeURIComponent(env.DB_USERNAME)}:${encodeURIComponent(env.DB_PASSWORD)}` +
    `@${env.DB_HOST}:${env.DB_PORT || '27017'}/${env.DB_NAME}` +
    `?authSource=${encodeURIComponent(env.DB_AUTH_SOURCE)}`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  const now = new Date();

  // ---- đơn vị
  const departments = db.collection('departments');
  let unit = await departments.findOne({ code: UNIT.code });
  if (unit) {
    console.log(`Đơn vị ${UNIT.code} đã có - bỏ qua.`);
  } else {
    const { insertedId } = await departments.insertOne({
      code: UNIT.code,
      name: UNIT.name,
      slug: slugify(UNIT.name),
      sortOrder: 0,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      __v: 0,
    });
    unit = { _id: insertedId };
    console.log(`Đã tạo đơn vị ${UNIT.code} - ${UNIT.name}.`);
  }

  // ---- vai trò phải có sẵn (server tạo lúc khởi động)
  const roleCodes = new Set(
    (await db.collection('roles').find({}, { projection: { code: 1 } }).toArray()).map((r) => r.code),
  );
  const missing = [...new Set(USERS.map((u) => u.role))].filter((c) => !roleCodes.has(c));
  if (missing.length) {
    throw new Error(`Thiếu vai trò ${missing.join(', ')} - khởi động server một lần để tạo vai trò.`);
  }

  // ---- tài khoản
  const users = db.collection('users');
  const hash = await bcrypt.hash(TEST_PASSWORD, 10);
  // Vai trò quản trị không gắn đơn vị - giống tài khoản quản trị đầu tiên.
  const adminAssignment = { roleCode: 'SUPER_ADMIN', scopeDepartmentId: null };
  for (const item of USERS) {
    if (await users.findOne({ username: item.username })) {
      if (item.admin) {
        const { modifiedCount } = await users.updateOne(
          { username: item.username, 'roleAssignments.roleCode': { $ne: 'SUPER_ADMIN' } },
          { $push: { roleAssignments: adminAssignment }, $set: { updatedAt: now } },
        );
        if (modifiedCount) console.log(`Đã gán thêm Quản trị hệ thống cho ${item.username}.`);
      }
      if (RESET_PASSWORD) {
        await users.updateOne(
          { username: item.username },
          { $set: { password: hash, passwordChangedAt: now, updatedAt: now } },
        );
        // Phiên cũ đăng nhập bằng mật khẩu trước - thu hồi cho khỏi lẫn.
        const user = await users.findOne({ username: item.username }, { projection: { _id: 1 } });
        await db.collection('refreshtokens').deleteMany({ userId: user._id });
        console.log(`Đã đặt lại mật khẩu ${item.username}.`);
      } else {
        console.log(`Tài khoản ${item.username} đã có - bỏ qua.`);
      }
      continue;
    }
    await users.insertOne({
      username: item.username,
      password: hash,
      fullName: item.fullName,
      position: item.position,
      rank: item.rank,
      departmentId: unit._id,
      roleAssignments: [
        { roleCode: item.role, scopeDepartmentId: unit._id },
        ...(item.admin ? [adminAssignment] : []),
      ],
      isActive: true,
      mustChangePassword: false,
      lastLoginAt: null,
      passwordChangedAt: null,
      createdAt: now,
      updatedAt: now,
      __v: 0,
    });
    console.log(`Đã tạo ${item.username} (${item.position} - ${item.fullName}).`);
  }

  console.log(`\nMật khẩu mọi tài khoản test: ${TEST_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
