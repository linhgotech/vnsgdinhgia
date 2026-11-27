import fs from 'node:fs';
import path from 'node:path';

const schemaPath = path.resolve(process.cwd(), 'apps/api/prisma/schema.prisma');
const content = fs.readFileSync(schemaPath, 'utf8');

const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
const violations = [];
const mappedTables = [];

let match;
while ((match = modelRegex.exec(content)) !== null) {
  const modelName = match[1];
  const body = match[2];
  const mapMatch = body.match(/@@map\("([^"]+)"\)/);
  if (!mapMatch) {
    violations.push(`Model ${modelName} thiếu @@map("vnsg_...")`);
    continue;
  }
  const tableName = mapMatch[1];
  mappedTables.push(tableName);
  if (!tableName.startsWith('vnsg_')) {
    violations.push(`Model ${modelName} có tên bảng '${tableName}' không bắt đầu bằng 'vnsg_'`);
  }
}

const indexMapRegex = /map:\s*"([^"]+)"/g;
while ((match = indexMapRegex.exec(content)) !== null) {
  const idxName = match[1];
  if (!idxName.startsWith('vnsg_')) {
    violations.push(`Index/Constraint '${idxName}' không bắt đầu bằng 'vnsg_'`);
  }
}

if (mappedTables.length < 20) {
  violations.push(`Yêu cầu tối thiểu 20 bảng vnsg_*, hiện chỉ tìm thấy ${mappedTables.length}`);
}

if (violations.length > 0) {
  console.error('VNSG_PREFIX_CHECK_FAILED:');
  for (const v of violations) {
    console.error('  -', v);
  }
  process.exit(1);
}

console.log(`VNSG_PREFIX_CHECK_PASSED: ${mappedTables.length} bảng và toàn bộ index/constraint đều mang tiền tố vnsg_.`);
