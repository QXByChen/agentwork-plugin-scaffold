// 保持零 import：使 vitest 能在未安装依赖的目录直接运行（见 README「测试」）。
export default {
  test: {
    include: ['tests/**/*.test.ts'],
  },
}
