export const TREE_DRAG = "application/x-quark-path";

let draggingPath: string | null = null;

export function beginTreeDrag(transfer: DataTransfer, path: string) {
  draggingPath = path;
  transfer.setData(TREE_DRAG, path);
  transfer.effectAllowed = "move";
}

export function endTreeDrag() {
  draggingPath = null;
}

export function treeDragPath(transfer: DataTransfer | null): string | null {
  const fromTransfer = transfer?.getData(TREE_DRAG) ?? "";
  return fromTransfer || draggingPath;
}

export function isTreeDrag(transfer: DataTransfer | null): boolean {
  if (draggingPath) return true;
  if (!transfer) return false;
  return Array.from(transfer.types).includes(TREE_DRAG);
}
