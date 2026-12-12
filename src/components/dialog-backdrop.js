export function bindDialogBackdrop(dialog) {
  let outsidePointer = false;
  const outside = (event) => {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  };
  dialog.addEventListener('pointerdown', (event) => {
    outsidePointer = outside(event);
  });
  dialog.addEventListener('click', (event) => {
    if (outsidePointer && outside(event)) dialog.close();
    outsidePointer = false;
  });
}
