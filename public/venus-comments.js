(() => {
  const STORAGE_KEY = 'venus_live_comments_v1';
  let active = false;
  let panelOpen = false;
  let editingId = null;

  function loadComments() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveComments(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota errors.
    }
  }

  let comments = loadComments();

  function detectSectionLabel(el) {
    const h = el.closest('section, form, aside, header, main')?.querySelector('h1, h2, h3');
    if (h && h.textContent) return h.textContent.trim().slice(0, 48);
    const btn = el.closest('button, a, label');
    if (btn && btn.textContent) return btn.textContent.trim().slice(0, 48);
    return document.querySelector('h1')?.textContent?.trim().slice(0, 48) || 'Interface VENUS';
  }

  function currentViewTag() {
    const h1 = document.querySelector('h1')?.textContent?.trim();
    const h2 = document.querySelector('h2')?.textContent?.trim();
    return (h1 || h2 || 'Écran').slice(0, 40);
  }

  const root = document.createElement('div');
  root.id = 'venus-comments-root';
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;font-family:system-ui,-apple-system,sans-serif;';
  document.body.appendChild(root);

  function render() {
    root.innerHTML = '';

    // Pin layer
    comments.forEach((c, idx) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.textContent = String(idx + 1);
      pin.title = `[${c.section}] ${c.text || '(sans texte)'}`;
      pin.style.cssText = `
        position:absolute;left:${c.xPct}%;top:${c.yPct}%;transform:translate(-50%,-50%);
        width:26px;height:26px;border-radius:999px;border:2px solid #1C1A17;
        background:#FDE047;color:#1C1A17;font-weight:800;font-size:12px;
        box-shadow:0 4px 12px rgba(0,0,0,.22);cursor:pointer;pointer-events:auto;
        display:flex;align-items:center;justify-content:center;
      `;
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        editingId = c.id;
        panelOpen = true;
        render();
      });
      root.appendChild(pin);
    });

    // Mode banner when placing pins
    if (active) {
      const banner = document.createElement('div');
      banner.textContent = 'Mode commentaire actif — cliquez n’importe où sur l’interface pour poser un post-it (Échap pour quitter)';
      banner.style.cssText = `
        position:fixed;top:12px;left:50%;transform:translateX(-50%);
        background:#3C5C37;color:#F4EFE6;padding:8px 14px;border-radius:999px;
        font-size:12px;font-weight:700;box-shadow:0 6px 18px rgba(0,0,0,.2);pointer-events:auto;
      `;
      root.appendChild(banner);
    }

    // Floating dock button
    const dock = document.createElement('div');
    dock.style.cssText = 'position:fixed;right:18px;bottom:18px;display:flex;gap:8px;align-items:center;pointer-events:auto;';

    const togglePinBtn = document.createElement('button');
    togglePinBtn.type = 'button';
    togglePinBtn.textContent = active ? '✕ Arrêter les post-its' : '＋ Poser un post-it';
    togglePinBtn.style.cssText = `
      background:${active ? '#DC2626' : '#3C5C37'};color:#F4EFE6;border:none;
      padding:9px 14px;border-radius:999px;font-size:12px;font-weight:700;
      box-shadow:0 6px 18px rgba(0,0,0,.2);cursor:pointer;
    `;
    togglePinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      active = !active;
      render();
    });

    const listBtn = document.createElement('button');
    listBtn.type = 'button';
    listBtn.textContent = `💬 ${comments.length}`;
    listBtn.title = 'Afficher la liste des commentaires';
    listBtn.style.cssText = `
      background:#FCF9F3;color:#1C1A17;border:1px solid #D8CEBC;
      padding:9px 13px;border-radius:999px;font-size:12px;font-weight:700;
      box-shadow:0 6px 18px rgba(0,0,0,.15);cursor:pointer;
    `;
    listBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      panelOpen = !panelOpen;
      render();
    });

    dock.appendChild(togglePinBtn);
    dock.appendChild(listBtn);
    root.appendChild(dock);

    if (panelOpen) {
      const panel = document.createElement('div');
      panel.style.cssText = `
        position:fixed;right:18px;bottom:68px;width:340px;max-width:calc(100vw - 36px);max-height:70vh;
        background:#FCF9F3;border:1px solid #D8CEBC;border-radius:16px;
        box-shadow:0 16px 40px rgba(0,0,0,.22);display:flex;flex-direction:column;
        overflow:hidden;pointer-events:auto;color:#1C1A17;
      `;
      panel.addEventListener('click', (e) => e.stopPropagation());

      const head = document.createElement('div');
      head.style.cssText = 'padding:12px 14px;background:#F4EFE6;border-bottom:1px solid #D8CEBC;display:flex;justify-content:space-between;align-items:center;';
      head.innerHTML = `<strong style="font-size:13px;">Post-its (${comments.length})</strong>`;
      const closeX = document.createElement('button');
      closeX.type = 'button';
      closeX.textContent = '✕';
      closeX.style.cssText = 'border:none;background:transparent;font-size:14px;cursor:pointer;color:#57534E;';
      closeX.addEventListener('click', () => { panelOpen = false; editingId = null; render(); });
      head.appendChild(closeX);
      panel.appendChild(head);

      const body = document.createElement('div');
      body.style.cssText = 'padding:10px 12px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;';

      if (comments.length === 0) {
        const empty = document.createElement('div');
        empty.textContent = 'Aucun commentaire. Cliquez sur « ＋ Poser un post-it » puis cliquez sur un élément de l’application.';
        empty.style.cssText = 'font-size:12px;color:#57534E;padding:12px 4px;text-align:center;';
        body.appendChild(empty);
      } else {
        comments.forEach((c, idx) => {
          const card = document.createElement('div');
          card.style.cssText = `background:${editingId === c.id ? '#FEF9C3' : '#FFFFFF'};border:1px solid ${editingId === c.id ? '#EAB308' : '#E5DEC9'};border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;`;

          const top = document.createElement('div');
          top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:700;color:#3C5C37;';
          const lbl = document.createElement('span');
          lbl.textContent = `${idx + 1}. [${c.view} › ${c.section}]`;
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = 'Supprimer';
          del.style.cssText = 'border:none;background:transparent;color:#B91C1C;font-size:11px;cursor:pointer;font-weight:600;';
          del.addEventListener('click', () => {
            comments = comments.filter((x) => x.id !== c.id);
            saveComments(comments);
            if (editingId === c.id) editingId = null;
            render();
          });
          top.appendChild(lbl);
          top.appendChild(del);

          const ta = document.createElement('textarea');
          ta.rows = 2;
          ta.value = c.text;
          ta.placeholder = 'Écrivez votre commentaire ici…';
          ta.style.cssText = 'width:100%;font-size:12px;padding:6px;border:1px solid #D8CEBC;border-radius:8px;resize:vertical;box-sizing:border-box;outline:none;';
          ta.addEventListener('input', () => {
            c.text = ta.value;
            saveComments(comments);
          });

          card.appendChild(top);
          card.appendChild(ta);
          body.appendChild(card);
        });
      }

      panel.appendChild(body);

      const foot = document.createElement('div');
      foot.style.cssText = 'padding:10px 12px;border-top:1px solid #D8CEBC;background:#F4EFE6;display:flex;gap:8px;justify-content:space-between;';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copier pour le chat';
      copyBtn.style.cssText = 'flex:1;background:#3C5C37;color:#F4EFE6;border:none;padding:8px 10px;border-radius:10px;font-size:12px;font-weight:700;cursor:pointer;';
      copyBtn.addEventListener('click', async () => {
        const text = comments.length === 0
          ? 'Aucun commentaire.'
          : 'Mes commentaires sur VENUS :\n' + comments.map((c, i) => `${i + 1}. [${c.view} › ${c.section}] ${c.text || '(sans texte)'}`).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          copyBtn.textContent = '✓ Copié !';
        } catch {
          window.prompt('Copiez vos commentaires :', text);
        }
        setTimeout(() => { copyBtn.textContent = 'Copier pour le chat'; }, 1600);
      });

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.textContent = 'Effacer';
      clearBtn.style.cssText = 'background:#FFFFFF;color:#B91C1C;border:1px solid #E5DEC9;padding:8px 10px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;';
      clearBtn.addEventListener('click', () => {
        if (comments.length === 0) return;
        comments = [];
        editingId = null;
        saveComments(comments);
        render();
      });

      foot.appendChild(copyBtn);
      foot.appendChild(clearBtn);
      panel.appendChild(foot);
      root.appendChild(panel);

      if (editingId) {
        const lastTa = body.querySelector('textarea');
        if (lastTa) setTimeout(() => {
          const idx = comments.findIndex((x) => x.id === editingId);
          const allTa = body.querySelectorAll('textarea');
          allTa[idx]?.focus();
        }, 0);
      }
    }
  }

  document.addEventListener('click', (e) => {
    if (!active) return;
    if (root.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();

    const target = e.target instanceof Element ? e.target : document.body;
    const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const xPct = Math.round((e.clientX / window.innerWidth) * 1000) / 10;
    const yPct = Math.round((e.clientY / window.innerHeight) * 1000) / 10;

    comments.push({
      id,
      view: currentViewTag(),
      section: detectSectionLabel(target),
      text: '',
      xPct,
      yPct
    });
    saveComments(comments);
    editingId = id;
    panelOpen = true;
    active = false;
    render();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && active) {
      active = false;
      render();
    }
  });

  render();
})();
