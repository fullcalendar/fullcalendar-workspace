// A drag can scroll an element that never received the pointerdown.
export const pendingDragScroll = new WeakSet<HTMLElement>()
