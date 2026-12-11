(() => {
  const endpoint = '/teacher/wifi-settings';
  const settings = document.getElementById('wifi-join-settings');
  const ssidInput = document.getElementById('wifi-join-ssid');
  const passwordInput = document.getElementById('wifi-join-password');
  const passwordToggle = document.getElementById('wifi-join-password-toggle');
  const securityInput = document.getElementById('wifi-join-security');
  const hiddenInput = document.getElementById('wifi-join-hidden');
  const image = document.getElementById('wifi-join-code');
  const status = document.getElementById('wifi-join-status');
  const saveStatus = document.getElementById('wifi-join-save-status');
  let canSave = false;
  let saveTimer;
  let pendingSave = Promise.resolve();

  function escapeWifiValue(value) {
    return value.replace(/[\\;,":]/g, '\\$&');
  }

  function readFields() {
    const security = securityInput.value;
    return {
      ssid: ssidInput.value,
      password: security === 'nopass' ? '' : passwordInput.value,
      security,
      hidden: hiddenInput.checked,
    };
  }

  function setPasswordVisibility(visible) {
    passwordInput.type = visible ? 'text' : 'password';
    const action = visible ? 'Hide' : 'Show';
    passwordToggle.textContent = action;
    passwordToggle.setAttribute('aria-label', `${action} Wi-Fi password`);
  }

  function updateCode({ ssid, password, security, hidden }) {
    const needsPassword = security !== 'nopass';
    passwordInput.disabled = !needsPassword;
    passwordToggle.disabled = !needsPassword;
    if (!needsPassword) setPasswordVisibility(false);

    let message = '';
    if (!ssid) {
      message = 'Enter the Wi-Fi network name.';
    } else if (new TextEncoder().encode(ssid).length > 32) {
      message = 'The Wi-Fi network name must fit in 32 bytes.';
    } else if (needsPassword && !password) {
      message = 'Enter the Wi-Fi password.';
    } else if (typeof qrcode !== 'function') {
      message = 'Unable to load the Wi-Fi QR generator. Reload the page to try again.';
    }

    image.hidden = Boolean(message);
    status.textContent = message;
    if (message) {
      image.removeAttribute('src');
      return;
    }

    const passwordField = needsPassword ? `P:${escapeWifiValue(password)};` : '';
    const hiddenField = hidden ? 'H:true;' : '';
    const payload = `WIFI:T:${security};S:${escapeWifiValue(ssid)};${passwordField}${hiddenField};`;
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const code = qrcode(0, 'M');
    code.addData(payload);
    code.make();
    image.src = code.createDataURL(8, 32);
  }

  async function loadSettings() {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (response.status === 404) {
        saveStatus.textContent = 'Restart the classroom web server to save Wi-Fi settings.';
        return;
      }
      if (response.status === 403) {
        saveStatus.textContent = 'Open the teacher page on the classroom server computer to use saved Wi-Fi settings.';
        return;
      }
      if (!response.ok) throw new Error('Unable to load Wi-Fi settings.');

      const saved = await response.json();
      ssidInput.value = saved.ssid;
      passwordInput.value = saved.password;
      securityInput.value = saved.security;
      hiddenInput.checked = saved.hidden;
      canSave = true;
      saveStatus.textContent = 'Changes save automatically on the server.';
    } catch {
      saveStatus.textContent = 'Unable to load saved Wi-Fi settings. Reload the page to try again.';
    } finally {
      settings.disabled = false;
      updateCode(readFields());
    }
  }

  async function saveSettings(body) {
    if (body !== JSON.stringify(readFields())) return;

    let message;
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      });
      message = response.ok ? 'Wi-Fi settings saved on the server.' : (await response.json()).error;
    } catch {
      message = 'Unable to save the Wi-Fi settings. Edit a field to try again.';
    }
    if (body === JSON.stringify(readFields())) saveStatus.textContent = message;
  }

  passwordToggle.addEventListener('click', () => setPasswordVisibility(passwordInput.type === 'password'));
  settings.addEventListener('input', () => {
    const values = readFields();
    updateCode(values);
    if (!canSave) return;

    clearTimeout(saveTimer);
    saveStatus.textContent = 'Saving Wi-Fi settings…';
    const body = JSON.stringify(values);
    saveTimer = setTimeout(() => {
      pendingSave = pendingSave.then(() => saveSettings(body));
    }, 350);
  });
  loadSettings();
})();
