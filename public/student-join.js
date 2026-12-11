(() => {
  const endpoint = '/teacher/student-join';
  const addressInput = document.getElementById('student-join-ip');
  const addressOptions = document.getElementById('student-join-addresses');
  const image = document.getElementById('student-join-code');
  const link = document.getElementById('student-join-link');
  const status = document.getElementById('student-join-status');
  let saveTimer;
  let pendingSave = Promise.resolve();

  function showCode({ url, qrCode }) {
    image.hidden = !qrCode;
    link.hidden = !url;
    if (url && qrCode) {
      image.src = qrCode;
      link.href = url;
      link.textContent = url;
    }
  }

  async function loadAddress() {
    try {
      const response = await fetch(endpoint);
      if (response.status === 404) {
        status.textContent = 'Restart the classroom web server, then reload this page to show the QR code.';
        return;
      }
      if (!response.ok) throw new Error('Unable to load the address.');

      const result = await response.json();
      addressInput.value = result.ip;
      for (const ip of result.addresses) {
        const option = document.createElement('option');
        option.value = ip;
        addressOptions.append(option);
      }
      showCode(result);
      addressInput.disabled = !result.canEdit;
      if (!result.canEdit) {
        status.textContent = 'Edit the address from the computer running the classroom server.';
      } else if (!result.ip) {
        status.textContent = 'Enter the server IP on the classroom network.';
      } else {
        status.textContent = result.isSaved ? 'Address saved on the server.' : 'Detected address. Edit if needed.';
      }
    } catch (error) {
      console.error('Unable to load the student join address:', error);
      status.textContent = 'Unable to load the address. Reload the page to try again.';
    }
  }

  async function saveAddress(ip) {
    if (addressInput.value.trim() !== ip) return;

    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip }),
        keepalive: true,
      });
      const result = await response.json();
      if (addressInput.value.trim() !== ip) return;

      if (!response.ok) {
        status.textContent = result.error;
        return;
      }
      showCode(result);
      status.textContent = 'Address saved on the server.';
    } catch (error) {
      console.error('Unable to save the student join address:', error);
      if (addressInput.value.trim() === ip) {
        status.textContent = 'Unable to save the address. Edit the field to try again.';
      }
    }
  }

  addressInput.addEventListener('input', () => {
    clearTimeout(saveTimer);
    const ip = addressInput.value.trim();
    showCode({});
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) {
      status.textContent = 'Enter a complete IPv4 address.';
      return;
    }

    status.textContent = 'Updating the join address…';
    saveTimer = setTimeout(() => {
      pendingSave = pendingSave.then(() => saveAddress(ip));
    }, 350);
  });

  loadAddress();
})();
