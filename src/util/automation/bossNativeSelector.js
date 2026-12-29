// 以函数源码注入页面，不能引用模块作用域。保留原始业务选择器约束，
// 只在有重复节点时逐层补充位置。跨文档点击还需排除其他 frame 的同名目标。
export function nativeSelector(
  target,
  base,
  documents = [target?.ownerDocument]
) {
  if (
    !target?.isConnected ||
    !documents.includes(target.ownerDocument) ||
    !target.matches(base)
  ) {
    return null;
  }
  const unique = (selector) =>
    documents.every((doc) => {
      const nodes = doc.querySelectorAll(selector);
      return doc === target.ownerDocument
        ? nodes.length === 1 && nodes[0] === target
        : nodes.length === 0;
    });
  if (unique(base)) return base;

  let path = "";
  for (let node = target; node?.parentElement; node = node.parentElement) {
    const index = Array.prototype.indexOf.call(
      node.parentElement.children,
      node
    );
    if (index < 0) return null;
    const part = CSS.escape(node.localName) + ":nth-child(" + (index + 1) + ")";
    path = path ? part + " > " + path : part;
    const selector = path + ":is(" + base + ")";
    if (unique(selector)) return selector;
  }
  return null;
}
