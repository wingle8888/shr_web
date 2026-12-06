(function () {
  function isImage(el) {
    return Boolean(el && el.closest && el.closest("img, picture, svg, canvas"));
  }

  function harden(img) {
    if (!img || img.dataset.imgLock === "1") return;
    img.dataset.imgLock = "1";
    img.setAttribute("draggable", "false");
    img.setAttribute("referrerpolicy", "same-origin");
  }

  function hardenAll(root) {
    const scope = root && root.querySelectorAll ? root : document;
    if (scope.querySelectorAll) scope.querySelectorAll("img").forEach(harden);
    if (root && root.tagName === "IMG") harden(root);
  }

  document.addEventListener(
    "contextmenu",
    (e) => {
      if (isImage(e.target)) e.preventDefault();
    },
    true
  );

  document.addEventListener(
    "dragstart",
    (e) => {
      if (isImage(e.target)) e.preventDefault();
    },
    true
  );

  hardenAll(document);
  const watcher = new MutationObserver((records) => {
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (node.nodeType === 1) hardenAll(node);
      });
    });
  });
  watcher.observe(document.documentElement, { childList: true, subtree: true });
})();
