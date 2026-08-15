# agentwork-plugin-scaffold

worldforge 插件与内容包脚手架生成器。用于生成：
- 规则插件仓库：`agentwork-plugin-*`
- 内容包目录：`packs/<namespace>/`

## 状态

仓库刚初始化，设计规格见 planning 仓库的 `scaffold-design.md`。当前只有骨架，命令与模板待实现。

## 计划命令

```bash
node src/cli.ts plugin <name>
node src/cli.ts pack <namespace>
node src/cli.ts validate plugin <path>
node src/cli.ts validate pack <path>
```

## 目录

```
src/cli.ts            # 命令入口（待实现）
templates/plugin/     # 插件仓库模板（待实现）
templates/pack/       # 内容包模板（待实现）
schemas/              # 校验 schema（待实现）
```
