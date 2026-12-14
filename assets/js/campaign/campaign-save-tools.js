(function (C) {
  'use strict';

  C.installSaveTools = function (manager, doc = document) {
    const root = doc.getElementById('campaignSaveTools');
    if (!root) return;
    const status = root.querySelector('#campaignSaveStatus');
    const reload = root.querySelector('#campaignSaveReload');
    const fileInput = root.querySelector('#campaignSaveFile');
    const importButton = root.querySelector('#campaignSaveImport');

    function showChange(message = '', canReload = false) {
      status.textContent = message;
      reload.hidden = !canReload;
    }

    manager.onChange((event, state, failure) => {
      if (event === 'SAVE_FAILED') showChange(failure.message, failure.reason === 'SAVE_CONFLICT');
      else if (event === 'SAVE_RELOADED') showChange('Progresso mais recente carregado.');
      else if (event === 'SAVE_IMPORTED') showChange('Progresso restaurado.');
      else showChange();
    });
    window.addEventListener('storage', event => {
      if ((event.key === C.STORAGE_KEY || event.key === null) && event.newValue !== manager.storageRevision) {
        showChange('O save da campanha mudou em outra aba.', true);
      }
    });

    reload.onclick = () => manager.reloadSave();
    root.querySelector('#campaignSaveExport').onclick = () => {
      const url = URL.createObjectURL(new Blob([manager.exportSave()], { type: 'application/json' }));
      const link = doc.createElement('a');
      link.href = url;
      link.download = 'circuito-dos-mestres-save.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    importButton.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) return showChange('O arquivo excede o tamanho aceito para um save.');
      importButton.disabled = true;
      try {
        const text = await file.text();
        if (manager.isStarted()) {
          const ui = C.CampaignGameUI;
          const confirmed = (ui && typeof ui.confirmDialog === 'function' && typeof doc?.body?.appendChild === 'function')
            ? await ui.confirmDialog({
                title: 'Importar Save da Campanha',
                message: 'Substituir o progresso atual pelo arquivo importado?',
                confirmLabel: 'Substituir progresso',
                cancelLabel: 'Cancelar',
                danger: true
              })
            : window.confirm('Substituir o progresso atual pelo arquivo importado?');
          if (!confirmed) return;
        }
        const result = await manager.withSaveLock(() => manager.importSave(text));
        if (!result.ok) showChange(result.message || 'Este arquivo não é um save válido da campanha.', result.reason === 'SAVE_CONFLICT');
      } catch {
        showChange('Não foi possível ler o arquivo de progresso.');
      } finally {
        importButton.disabled = false;
      }
    };
  };
})(window.PBACampaign);
