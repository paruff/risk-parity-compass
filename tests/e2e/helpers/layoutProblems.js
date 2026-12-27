// What doesn't fit in a card: parts off screen or scrolling sideways, and words split or cut off.
export const layoutProblems = card =>
  card.evaluate(el => {
    const found = [];
    const edge = el.getBoundingClientRect();
    if (edge.right > window.innerWidth) found.push('off screen');
    for (const part of [el, ...el.querySelectorAll('*')]) {
      const { overflowX } = getComputedStyle(part);
      if (overflowX === 'auto' && part.scrollWidth > part.clientWidth) found.push('scrolls');
    }
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const headings = texts.currentNode.parentElement.closest('thead');
      if (headings?.getBoundingClientRect().height < 2) continue;
      if (texts.currentNode.parentElement.closest('select')) continue;
      for (const { 0: word, index } of texts.currentNode.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(texts.currentNode, index);
        range.setEnd(texts.currentNode, index + word.length);
        const boxes = [...range.getClientRects()];
        if (boxes.length > 1) found.push(`split: ${word}`);
        if (boxes.some(b => b.right > edge.right)) found.push(`outside: ${word}`);
      }
    }
    return found;
  });
