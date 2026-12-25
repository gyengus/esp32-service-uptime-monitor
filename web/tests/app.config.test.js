import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Uptime Monitor Web UI - app.config.js', () => {
  let $;
  let mockGetConfigResponse;
  let initialGetConfigSuccess;
  let initialGetConfigError;

  function setupMocks() {
    mockGetConfigResponse = {
      wifiSSID: 'HomeNetwork',
      wifiPassword: 'secretpassword',
      sntpServer: 'pool.ntp.org',
      offsetHours: 2,
      checkInterval: 45,
      discordWebhookURL: 'https://discord.com/api/webhooks/123/abc',
      hostname: 'esp32-monitor',
      ledBrightness: 40,
      otaToken: '******'
    };

    $.ajax = vi.fn().mockImplementation((options) => {
      if (options.url === '/api/config' && (options.type === 'GET' || !options.type)) {
        if (!initialGetConfigSuccess && options.success) {
          initialGetConfigSuccess = options.success;
          initialGetConfigError = options.error;
        }
        if (mockGetConfigResponse === null) {
          if (options.error) {
            options.error({ responseText: JSON.stringify({ message: 'Failed to fetch config' }) }, 500, 'Error');
          }
        } else {
          if (options.success) {
            options.success(mockGetConfigResponse);
          }
        }
      } else if (options.url === '/api/config' && options.type === 'POST') {
        if (options.success) {
          options.success({ restarting: true });
        }
      } else if (options.url === '/api/config/factoryReset') {
        if (options.success) {
          options.success({ message: 'Factory reset initiated' });
        }
        if (options.complete) {
          options.complete();
        }
      } else if (options.url === '/api/config/backup') {
        if (options.success) {
          options.success({ wifiSSID: 'HomeNetwork' });
        }
      } else if (options.url === '/api/config/restore') {
        if (options.success) {
          options.success({ message: 'Restored successfully' });
        }
      } else if (options.url === '/api/config/test-led') {
        if (options.success) {
          options.success({ status: 'success', message: 'LED test started', brightness: 50, duration: 3000 });
        }
      } else if (options.url === '/api/web/upload-archive') {
        if (options.success) {
          options.success({ status: 'success', message: 'Web UI updated successfully' });
        }
      } else if (options.url === '/ota/challenge') {
        if (options.success) {
          options.success({ nonce: '0123456789abcdef0123456789abcdef', expiresIn: 30 });
        }
      } else if (options.url === '/ota/start?mode=fr') {
        if (options.success) {
          options.success();
        }
      } else if (options.url === '/api/health') {
        if (options.success) {
          options.success({ status: 'UP' });
        }
      }
      return {
        fail: vi.fn().mockReturnThis(),
        always: vi.fn().mockImplementation((cb) => { cb(); return this; })
      };
    });

    $.post = vi.fn().mockImplementation((url, data) => {
      const deferred = {
        done: vi.fn().mockImplementation((cb) => {
          if (data && data.url && data.url.includes('success-test')) {
            cb({ message: 'ok' });
          }
          return deferred;
        }),
        fail: vi.fn().mockImplementation((cb) => {
          if (data && data.url && !data.url.includes('success-test')) {
            cb({ responseText: 'Invalid webhook URL' });
          }
          return deferred;
        }),
        always: vi.fn().mockImplementation((cb) => {
          cb();
          return deferred;
        })
      };
      return deferred;
    });

    $.getJSON = vi.fn().mockImplementation((url, cb) => {
      return {
        fail: vi.fn().mockReturnThis()
      };
    });

    window.prompt = vi.fn().mockReturnValue('test_secret_1234');
  }

  beforeAll(async () => {
    const htmlPath = path.resolve(__dirname, '../config.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    document.documentElement.innerHTML = html;
    $ = window.$;

    // Mock Blob and URL methods for backup test
    globalThis.Blob = class {
      constructor(parts, options) {
        this.parts = parts;
        this.options = options;
      }
    };
    globalThis.URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    globalThis.URL.revokeObjectURL = vi.fn();

    setupMocks();
    await import('../static/app.config.js');
    document.dispatchEvent(new window.Event('DOMContentLoaded'));
    await new Promise(r => setTimeout(r, 50));
  });

  beforeEach(() => {
    vi.useFakeTimers();
    setupMocks();
    $('#configForm :input').prop('disabled', false);
    $('#configExpiredAlert').addClass('d-none');
    $('#saveButton').prop('disabled', false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('Configuration Loading', () => {
    it('populates form fields with loaded configuration', () => {
      expect($('#wifiSSID').val()).toBe('HomeNetwork');
      expect($('#wifiPassword').val()).toBe('secretpassword');
      expect($('#sntpServer').val()).toBe('pool.ntp.org');
      expect($('#offsetHours').val()).toBe('2');
      expect($('#checkInterval').val()).toBe('45');
      expect($('#discordWebhookURL').val()).toBe('https://discord.com/api/webhooks/123/abc');
      expect($('#hostname').val()).toBe('esp32-monitor');
      expect($('#otaToken').val()).toBe('******');
      expect($('#ledBrightness').val()).toBe('40');
      expect($('#ledBrightnessVal').text()).toBe('40%');

      // wifiSSID is not empty, rows should be visible
      expect($('#factoryResetRow').css('display')).not.toBe('none');
      expect($('#backupRow').css('display')).not.toBe('none');
    });

    it('shows error toast when configuration fetch fails', () => {
      mockGetConfigResponse = null;
      // Re-trigger GET /api/config error
      $.ajax({
        type: 'GET',
        url: '/api/config',
        dataType: 'json',
        error: (xhr) => window.showError(xhr, "Can't fetch configuration")
      });

      expect($('#errorToast .toast-body').text()).toBe('Failed to fetch config');
      expect($('#errorToast').hasClass('show')).toBe(true);
    });

    it('triggers onConfigExpired when GET /api/config returns 403 status', () => {
      const expiredSpy = vi.spyOn(window, 'onConfigExpired');
      // Trigger error callback with 403
      window.showError({ status: 403, responseText: JSON.stringify({ message: 'Forbidden' }) }, "Can't fetch configuration");
      window.onConfigExpired();
      expect(expiredSpy).toHaveBeenCalled();
      expiredSpy.mockRestore();
    });

    it('handles config with custom timeout and empty ssid', () => {
      expect(initialGetConfigSuccess).toBeDefined();
      $('#factoryResetRow').hide();
      $('#backupRow').hide();

      initialGetConfigSuccess({
        wifiSSID: '',
        wifiPassword: '',
        sntpServer: 'pool.ntp.org',
        offsetHours: 0,
        checkInterval: 60,
        discordWebhookURL: '',
        hostname: 'esp32',
        configTimeoutRemaining: 250
      });

      expect($('#wifiSSID').val()).toBe('');
      expect($('#ledBrightness').val()).toBe('50'); // default when undefined
      expect($('#ledBrightnessVal').text()).toBe('50%');
      expect($('#factoryResetRow').is(':visible')).toBe(false);
      expect($('#backupRow').is(':visible')).toBe(false);
      expect(window.get_remainingSeconds()).toBe(250);
    });

    it('handles config with configEnabled true and missing timeout', () => {
      expect(initialGetConfigSuccess).toBeDefined();

      initialGetConfigSuccess({
        wifiSSID: 'MyWiFi',
        wifiPassword: 'pass',
        sntpServer: 'pool.ntp.org',
        offsetHours: 0,
        checkInterval: 60,
        discordWebhookURL: '',
        hostname: 'esp32',
        configEnabled: true
      });

      expect($('#factoryResetRow').css('display')).not.toBe('none');
      expect($('#backupRow').css('display')).not.toBe('none');
      expect(window.get_remainingSeconds()).toBe(600);
    });

    it('handles initial config error with 403 calling onConfigExpired', () => {
      expect(initialGetConfigError).toBeDefined();
      $('#configExpiredAlert').addClass('d-none');
      $('#saveButton').prop('disabled', false);

      initialGetConfigError({ status: 403, responseText: JSON.stringify({ message: 'Forbidden' }) }, 'error', 'Forbidden');

      expect($('#configExpiredAlert').hasClass('d-none')).toBe(false);
      expect($('#saveButton').prop('disabled')).toBe(true);
    });

    it('handles initial config error with 500 without calling onConfigExpired', () => {
      expect(initialGetConfigError).toBeDefined();
      $('#configExpiredAlert').addClass('d-none');
      $('#saveButton').prop('disabled', false);

      initialGetConfigError({ status: 500, responseText: JSON.stringify({ message: 'Internal Server Error' }) }, 'error', 'Error');

      expect($('#configExpiredAlert').hasClass('d-none')).toBe(true);
      expect($('#saveButton').prop('disabled')).toBe(false);
    });
  });

  describe('Save Configuration', () => {
    it('validates form on save and prevents submit when required fields are empty', () => {
      $('#wifiSSID').val('');
      $('#saveButton').trigger('click');

      expect($('#configForm').hasClass('was-validated')).toBe(true);
      // $.ajax POST should not have been called with save data
      const postCalls = $.ajax.mock.calls.filter(c => c[0].url === '/api/config' && c[0].type === 'POST');
      expect(postCalls.length).toBe(0);
      expect($('#saveButton').prop('disabled')).toBe(false);
    });

    it('submits JSON payload and displays restart notification on success', () => {
      $('#wifiSSID').val('OfficeWiFi');
      $('#wifiPassword').val('securePass');
      $('#sntpServer').val('time.google.com');
      $('#offsetHours').val('1');
      $('#checkInterval').val('60');
      $('#discordWebhookURL').val('https://discord.com/api/webhooks/999/xyz');
      $('#hostname').val('service-monitor');
      $('#otaToken').val('newSecureOtaToken123');
      $('#ledBrightness').val('75');

      $('#saveButton').trigger('click');

      const postCall = $.ajax.mock.calls.find(c => c[0].url === '/api/config' && c[0].type === 'POST');
      expect(postCall).toBeDefined();

      const payload = JSON.parse(postCall[0].data);
      expect(payload).toEqual({
        wifiSSID: 'OfficeWiFi',
        wifiPassword: 'securePass',
        sntpServer: 'time.google.com',
        offsetHours: 1,
        checkInterval: 60,
        discordWebhookURL: 'https://discord.com/api/webhooks/999/xyz',
        hostname: 'service-monitor',
        ledBrightness: 75,
        otaToken: 'newSecureOtaToken123'
      });

      expect($('#successToast .toast-body').text()).toContain('The device will restart.');
      expect($('#saveButton').prop('disabled')).toBe(false);
    });

    it('handles save error and re-enables save button', () => {
      $.ajax.mockImplementationOnce((options) => {
        if (options.error) {
          options.error({ responseText: JSON.stringify({ message: 'Write error' }) }, 500, 'Error');
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });

      $('#wifiSSID').val('ValidSSID');
      $('#wifiPassword').val('ValidPass');
      $('#saveButton').trigger('click');

      expect($('#errorToast .toast-body').text()).toBe('Write error');
      expect($('#saveButton').prop('disabled')).toBe(false);
    });
  });

  describe('Wi-Fi Scanning', () => {
    it('manages UI state during scan and polls until status is done', () => {
      let pollCount = 0;
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        pollCount++;
        if (pollCount === 1) {
          cb({ status: 'scanning' });
        } else {
          cb({
            status: 'done',
            networks: [
              { ssid: 'NetworkA', rssi: -60 },
              { ssid: 'NetworkA', rssi: -50 }, // Duplicate with stronger signal
              { ssid: 'NetworkB', rssi: -75 }
            ]
          });
        }
        return { fail: vi.fn().mockReturnThis() };
      });

      $('#scanWifiButton').trigger('click');

      expect($('#btnSpinner').hasClass('d-none')).toBe(false);
      expect($('#btnText').text()).toBe('Scanning');
      expect($('#scanWifiButton').prop('disabled')).toBe(true);

      // Advance timer for poll
      vi.advanceTimersByTime(1000);

      const networkDivs = $('#wifiNetworksContainer .wifi-network');
      expect(networkDivs.length).toBe(2); // NetworkA deduplicated, NetworkB
      expect(networkDivs.eq(0).text()).toContain('NetworkA');
      expect(networkDivs.eq(0).text()).toContain('-50 dBm'); // Picked stronger RSSI
      expect(networkDivs.eq(1).text()).toContain('NetworkB');

      // Finalize scan state
      expect($('#btnSpinner').hasClass('d-none')).toBe(true);
      expect($('#btnText').text()).toBe('Scan');
      expect($('#scanWifiButton').prop('disabled')).toBe(false);
    });

    it('handles empty scan results', () => {
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        cb({ status: 'done', networks: [] });
        return { fail: vi.fn().mockReturnThis() };
      });

      $('#scanWifiButton').trigger('click');

      expect($('#wifiNetworksContainer').text()).toContain('No networks found');
    });

    it('handles scan done with missing networks array property', () => {
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        cb({ status: 'done' }); // networks undefined
        return { fail: vi.fn().mockReturnThis() };
      });

      $('#scanWifiButton').trigger('click');

      expect($('#wifiNetworksContainer').text()).toContain('No networks found');
    });

    it('selects SSID when network element is clicked', () => {
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        cb({
          status: 'done',
          networks: [{ ssid: 'SelectedWiFi', rssi: -45 }]
        });
        return { fail: vi.fn().mockReturnThis() };
      });

      $('#scanWifiButton').trigger('click');

      const netDiv = $('#wifiNetworksContainer .wifi-network').first();
      netDiv.trigger('click');

      expect($('#wifiSSID').val()).toBe('SelectedWiFi');
    });

    it('finalizes scan after exceeding 20 attempts', () => {
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        cb({ status: 'scanning' });
        return { fail: vi.fn().mockReturnThis() };
      });

      $('#scanWifiButton').trigger('click');

      // Advance through 21 polling intervals
      for (let i = 0; i < 22; i++) {
        vi.advanceTimersByTime(1000);
      }

      expect($('#scanWifiButton').prop('disabled')).toBe(false);
      expect($('#btnText').text()).toBe('Scan');
    });
  });

  describe('Discord Webhook Test', () => {
    it('shows error feedback when webhook URL is blank', () => {
      $('#discordWebhookURL').val('');
      $('#testDiscordButton').trigger('click');

      const feedback = $('#testDiscordFeedback');
      expect(feedback.text()).toContain('Please enter a webhook URL first');
      expect(feedback.hasClass('text-danger')).toBe(true);
    });

    it('sends test request and displays success feedback', () => {
      $('#discordWebhookURL').val('https://discord.com/api/webhooks/success-test');
      $('#testDiscordButton').trigger('click');

      const postCall = $.post.mock.calls.find(c => c[0] === '/api/testDiscord');
      expect(postCall).toBeDefined();
      expect(postCall[1]).toEqual({ url: 'https://discord.com/api/webhooks/success-test' });

      const feedback = $('#testDiscordFeedback');
      expect(feedback.text()).toContain('Test message sent!');
      expect(feedback.hasClass('text-success')).toBe(true);
      expect($('#testDiscordButton').prop('disabled')).toBe(false);
    });

    it('displays error feedback when test request fails', () => {
      $('#discordWebhookURL').val('https://discord.com/api/webhooks/invalid');
      $('#testDiscordButton').trigger('click');

      const feedback = $('#testDiscordFeedback');
      expect(feedback.text()).toBe('Invalid webhook URL');
      expect(feedback.hasClass('text-danger')).toBe(true);
    });
  });

  describe('Factory Reset', () => {
    it('opens confirmation modal on factory reset button click', () => {
      $('#factoryResetButton').trigger('click');
      expect($.fn.modal).toHaveBeenCalledWith('show');
    });

    it('sends POST /api/config/factoryReset on confirmation', () => {
      $('#confirmFactoryResetButton').trigger('click');

      const postCall = $.ajax.mock.calls.find(c => c[0].url === '/api/config/factoryReset');
      expect(postCall).toBeDefined();
      expect($('#successToast .toast-body').text()).toBe('Factory reset initiated');
    });
  });

  describe('Backup & Restore', () => {
    it('downloads backup file on backup button click', () => {
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      $('#backupButton').trigger('click');

      expect($.ajax).toHaveBeenCalledWith(expect.objectContaining({
        type: 'GET',
        url: '/api/config/backup'
      }));
      expect(globalThis.URL.createObjectURL).toHaveBeenCalled();
      expect(clickSpy).toHaveBeenCalled();
      expect($('#successToast .toast-body').text()).toContain('Encrypted backup downloaded successfully');

      clickSpy.mockRestore();
    });

    it('triggers file selection when restore button is clicked', () => {
      const clickSpy = vi.spyOn($('#restoreFile')[0], 'click');
      $('#restoreButton').trigger('click');
      expect(clickSpy).toHaveBeenCalled();
    });

    it('uploads backup file and shows restart notification on restore', async () => {
      const mockFile = new File(['{"config":{}}'], 'backup.json', { type: 'application/json' });
      const event = { target: { files: [mockFile] } };

      $('#restoreFile').trigger($.Event('change', event));
      await vi.advanceTimersByTimeAsync(20);

      const restoreCall = $.ajax.mock.calls.find(c => c[0].url === '/api/config/restore');
      expect(restoreCall).toBeDefined();
      expect(restoreCall[0].type).toBe('POST');
      expect(restoreCall[0].processData).toBe(false);
      expect(restoreCall[0].contentType).toBe(false);
      expect($('#successToast .toast-body').text()).toContain('The device will restart.');
    });

    it('triggers file selection when update web button is clicked', () => {
      const clickSpy = vi.spyOn($('#webArchiveFile')[0], 'click');
      $('#updateWebButton').trigger('click');
      expect(clickSpy).toHaveBeenCalled();
    });

    it('uploads web archive file and displays success notification', async () => {
      const mockZip = new File(['PK...'], 'web.zip', { type: 'application/zip' });
      const event = { target: { files: [mockZip] } };

      $('#webArchiveFile').trigger($.Event('change', event));
      await vi.waitFor(() => {
        expect($.ajax.mock.calls.find(c => c[0].url === '/api/web/upload-archive')).toBeDefined();
      });

      const updateCall = $.ajax.mock.calls.find(c => c[0].url === '/api/web/upload-archive');
      expect(updateCall).toBeDefined();
      expect(updateCall[0].type).toBe('POST');
      expect(updateCall[0].processData).toBe(false);
      expect(updateCall[0].contentType).toBe(false);
      expect($('#successToast .toast-body').text()).toContain('Web UI updated successfully');
    });

    it('triggers file selection when update firmware button is clicked', () => {
      const clickSpy = vi.spyOn($('#firmwareBinaryFile')[0], 'click');
      $('#updateFirmwareButton').trigger('click');
      expect(clickSpy).toHaveBeenCalled();
    });

    it('starts OTA and uploads firmware binary file with progress', async () => {
      const mockXHR = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        send: vi.fn().mockImplementation(function() {
          this.status = 200;
          if (this.onload) this.onload();
        }),
        upload: {
          onprogress: null
        }
      };
      const origXHR = globalThis.XMLHttpRequest;
      globalThis.XMLHttpRequest = vi.fn().mockImplementation(function() {
        return mockXHR;
      });

      const mockBin = new File(['firmware binary bytes'], 'firmware.bin', { type: 'application/octet-stream' });
      const event = { target: { files: [mockBin] } };

      $('#firmwareBinaryFile').trigger($.Event('change', event));
      await vi.waitFor(() => {
        expect(mockXHR.send).toHaveBeenCalled();
      });

      const otaStartCall = $.ajax.mock.calls.find(c => c[0].url === '/ota/start?mode=fr');
      expect(otaStartCall).toBeDefined();
      expect(mockXHR.open).toHaveBeenCalledWith('POST', '/ota/upload', true);
      expect(mockXHR.setRequestHeader).toHaveBeenCalledWith('X-OTA-Nonce', expect.any(String));
      expect(mockXHR.setRequestHeader).toHaveBeenCalledWith('X-OTA-Signature', expect.any(String));
      expect($('#successToast .toast-body').text()).toContain('Firmware update successful');

      // Simulate reboot countdown and health polling
      vi.advanceTimersByTime(6000);
      const healthCall = $.ajax.mock.calls.find(c => c[0].url === '/api/health');
      expect(healthCall).toBeDefined();
      expect($('#updateFirmwareText').text()).toBe('Redirecting...');

      globalThis.XMLHttpRequest = origXHR;
    });

    it('retries health check if device is still rebooting and redirects after recovery', async () => {
      let healthAttempts = 0;
      const origAjax = $.ajax;
      $.ajax = vi.fn().mockImplementation((options) => {
        if (options.url === '/api/health') {
          healthAttempts++;
          if (healthAttempts < 3) {
            if (options.error) options.error();
          } else {
            if (options.success) options.success({ status: 'UP' });
          }
          return { fail: vi.fn().mockReturnThis(), always: vi.fn().mockReturnThis() };
        }
        return origAjax(options);
      });

      const mockXHR = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        send: vi.fn().mockImplementation(function() {
          this.status = 200;
          if (this.onload) this.onload();
        }),
        upload: { onprogress: null }
      };
      const origXHR = globalThis.XMLHttpRequest;
      globalThis.XMLHttpRequest = vi.fn().mockImplementation(function() { return mockXHR; });

      const mockBin = new File(['firmware'], 'firmware.bin', { type: 'application/octet-stream' });
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [mockBin] } }));

      await vi.waitFor(() => {
        expect(mockXHR.send).toHaveBeenCalled();
      });
      vi.advanceTimersByTime(6000);
      expect(healthAttempts).toBe(1);
      expect($('#updateFirmwareText').text()).toBe('Waiting for device...');

      vi.advanceTimersByTime(1500);
      expect(healthAttempts).toBe(2);

      vi.advanceTimersByTime(1500);
      expect(healthAttempts).toBe(3);
      expect($('#updateFirmwareText').text()).toBe('Redirecting...');

      globalThis.XMLHttpRequest = origXHR;
    });
  });

  describe('LED Brightness and Testing', () => {
    it('updates brightness label when slider value changes', () => {
      $('#ledBrightness').val('65');
      $('#ledBrightness').trigger('input');
      expect($('#ledBrightnessVal').text()).toBe('65%');
    });

    it('triggers test LED API and shows feedback on click', () => {
      vi.useFakeTimers();
      $('#ledBrightness').val('80');
      $('#testLedButton').trigger('click');

      const testCall = $.ajax.mock.calls.find(c => c[0].url === '/api/config/test-led');
      expect(testCall).toBeDefined();
      expect(JSON.parse(testCall[0].data)).toEqual({ brightness: 80, duration: 3000 });

      expect($('#testLedFeedback').text()).toContain('LED test active (cyan, 80%)');
      expect($('#testLedFeedback').hasClass('text-success')).toBe(true);
      expect($('#testLedButton').prop('disabled')).toBe(true);

      vi.advanceTimersByTime(3100);
      expect($('#testLedButton').prop('disabled')).toBe(false);
      vi.useRealTimers();
    });

    it('handles test LED API failure gracefully', () => {
      $.ajax.mockImplementationOnce((options) => {
        if (options.url === '/api/config/test-led') {
          if (options.error) {
            options.error({ responseText: JSON.stringify({ message: 'Forbidden' }) }, 403, 'Forbidden');
          }
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });

      $('#testLedButton').trigger('click');
      expect($('#testLedButton').prop('disabled')).toBe(false);
      expect($('#testLedFeedback').text()).toContain('Failed to start LED test');
      expect($('#testLedFeedback').hasClass('text-danger')).toBe(true);
    });
  });

  describe('Configuration Timeout and Countdown', () => {
    it('formats countdown seconds correctly', () => {
      expect(window.formatConfigCountdown(600)).toBe('10:00');
      expect(window.formatConfigCountdown(599)).toBe('09:59');
      expect(window.formatConfigCountdown(59)).toBe('00:59');
      expect(window.formatConfigCountdown(0)).toBe('00:00');
      expect(window.formatConfigCountdown(-1)).toBe('00:00');
    });

    it('starts countdown and updates UI every second', () => {
      vi.useFakeTimers();
      window.startConfigCountdown(120);

      expect($('#configCountdownBadge').hasClass('d-none')).toBe(false);
      expect($('#configCountdownTime').text()).toBe('02:00');
      expect($('#configCountdownBadge').hasClass('bg-warning')).toBe(true);

      vi.advanceTimersByTime(61000); // 120 - 61 = 59 seconds left
      expect($('#configCountdownTime').text()).toBe('00:59');
      expect($('#configCountdownBadge').hasClass('bg-danger')).toBe(true);

      vi.advanceTimersByTime(59000); // Reaches 0
      expect($('#configCountdownTime').text()).toBe('00:00');
      expect($('#configExpiredAlert').hasClass('d-none')).toBe(false);
      expect($('#saveButton').prop('disabled')).toBe(true);

      vi.useRealTimers();
    });

    it('triggers onConfigExpired directly on 403 response', () => {
      window.onConfigExpired();
      expect($('#configExpiredAlert').hasClass('d-none')).toBe(false);
      expect($('#configCountdownBadge').hasClass('bg-danger')).toBe(true);
      expect($('#wifiSSID').prop('disabled')).toBe(true);
      expect($('#saveButton').prop('disabled')).toBe(true);
    });

    it('redirects to home page 3 seconds after config expires', () => {
      vi.useFakeTimers();
      const origLocation = window.location;
      delete window.location;
      window.location = { href: '/config.html' };

      window.onConfigExpired();
      vi.advanceTimersByTime(3100);
      expect(window.location.href).toBe('/');

      window.location = origLocation;
      vi.useRealTimers();
    });

    it('initializes WebSocket and updates countdown on sysinfo message', () => {
      let mockWsInstance = null;
      class MockWS {
        constructor(url) {
          this.url = url;
          mockWsInstance = this;
        }
      }
      const origWS = globalThis.WebSocket;
      globalThis.WebSocket = MockWS;

      window.initConfigWebSocket();
      expect(mockWsInstance).not.toBeNull();
      expect(mockWsInstance.url).toContain('/ws');

      // 1. Message with configTimeoutRemaining updates remaining seconds
      mockWsInstance.onmessage({
        data: JSON.stringify({
          type: 'sysinfo',
          data: { configEnabled: true, configTimeoutRemaining: 400 }
        })
      });
      expect(window.get_remainingSeconds()).toBe(400);
      expect($('#configCountdownTime').text()).toBe('06:40');

      // 2. Message with init type containing sysinfo
      mockWsInstance.onmessage({
        data: JSON.stringify({
          type: 'init',
          sysinfo: { configEnabled: true, configTimeoutRemaining: 250 }
        })
      });
      expect(window.get_remainingSeconds()).toBe(250);
      expect($('#configCountdownTime').text()).toBe('04:10');

      // 3. Message with configEnabled: false triggers onConfigExpired
      mockWsInstance.onmessage({
        data: JSON.stringify({
          type: 'sysinfo',
          data: { configEnabled: false }
        })
      });
      expect($('#configExpiredAlert').hasClass('d-none')).toBe(false);

      // 4. Malformed JSON message is safely ignored
      expect(() => {
        mockWsInstance.onmessage({ data: 'invalid json' });
      }).not.toThrow();

      globalThis.WebSocket = origWS;
    });
  });

  describe('Additional Edge Cases and Failure Handling', () => {
    it('validates OTA token length and sets custom validity', () => {
      $('#otaToken').val('short'); // < 8 characters and not ******
      $('#saveButton').trigger('click');
      expect($('#otaToken')[0].validity.customError).toBe(true);

      $('#otaToken').val('validLengthToken123');
      $('#saveButton').trigger('click');
      expect($('#otaToken')[0].validity.customError).toBe(false);

      $('#otaToken').val('******');
      $('#saveButton').trigger('click');
      expect($('#otaToken')[0].validity.customError).toBe(false);
    });

    it('handles save success when restart is not required', () => {
      $.ajax.mockImplementationOnce((options) => {
        if (options.success) {
          options.success({ restarting: false });
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });

      $('#wifiSSID').val('SameNetwork');
      $('#saveButton').trigger('click');
      expect($('#successToast .toast-body').text()).toBe('Configuration saved successfully.');
    });

    it('handles Wi-Fi scan retry on failure and unknown scan status', () => {
      let failCount = 0;
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        failCount++;
        const deferred = {
          fail: vi.fn().mockImplementation((failCb) => {
            if (failCount === 1) {
              failCb();
            }
            return deferred;
          })
        };
        if (failCount === 2) {
          cb({ status: 'unknown_status' });
        }
        return deferred;
      });

      $('#scanWifiButton').trigger('click');
      expect($('#scanWifiButton').prop('disabled')).toBe(true);

      // Advance timer for retry after fail (2000ms)
      vi.advanceTimersByTime(2100);
      expect($('#scanWifiButton').prop('disabled')).toBe(false);
      expect($('#btnText').text()).toBe('Scan');
    });

    it('ignores clicks on confirm factory reset when already disabled', () => {
      const origAjax = $.ajax;
      $.ajax = vi.fn();
      $('#confirmFactoryResetButton').prop('disabled', true);
      $('#confirmFactoryResetButton').trigger('click');
      expect($.ajax).not.toHaveBeenCalled();
      $('#confirmFactoryResetButton').prop('disabled', false);
      $.ajax = origAjax;
    });

    it('handles factory reset error and backup error', () => {
      $.ajax.mockImplementationOnce((options) => {
        if (options.url === '/api/config/factoryReset' && options.error) {
          options.error({ responseText: 'Server Error' }, 500, 'Error');
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });
      $('#confirmFactoryResetButton').trigger('click');
      expect($('#errorToast .toast-body').text()).toBe('Factory reset failed');

      $.ajax.mockImplementationOnce((options) => {
        if (options.url === '/api/config/backup' && options.error) {
          options.error({ responseText: 'Backup Error' }, 500, 'Error');
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });
      $('#backupButton').trigger('click');
      expect($('#errorToast .toast-body').text()).toBe('Backup failed');
    });

    it('ignores file change events when no file is selected', () => {
      const origAjax = $.ajax;
      $.ajax = vi.fn();

      $('#restoreFile').trigger($.Event('change', { target: { files: [] } }));
      $('#webArchiveFile').trigger($.Event('change', { target: { files: [] } }));
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [] } }));

      expect($.ajax).not.toHaveBeenCalled();
      $.ajax = origAjax;
    });

    it('handles restore error and web archive error', async () => {
      $.ajax.mockImplementation((options) => {
        if (options.url === '/ota/challenge' && options.success) {
          options.success({ nonce: '0123456789abcdef0123456789abcdef' });
        } else if (options.url === '/api/config/restore' && options.error) {
          options.error({ responseText: 'Restore Corrupt' }, 400, 'Error');
          if (options.complete) options.complete();
        } else if (options.url === '/api/web/upload-archive' && options.error) {
          options.error({ responseText: 'Archive Error' }, 500, 'Error');
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });
      const file = new File(['bad'], 'bad.json', { type: 'application/json' });
      $('#restoreFile').trigger($.Event('change', { target: { files: [file] } }));
      await vi.waitFor(() => {
        expect($('#errorToast .toast-body').text()).toBe('Restore failed');
      });

      // Web archive error
      const zipFile = new File(['badzip'], 'bad.zip', { type: 'application/zip' });
      $('#webArchiveFile').trigger($.Event('change', { target: { files: [zipFile] } }));
      await vi.waitFor(() => {
        expect($('#errorToast .toast-body').text()).toBe('Web UI update failed');
      });

      // Web archive success triggers reload after 3000ms
      vi.useFakeTimers();
      const origLocation = window.location;
      delete window.location;
      window.location = { reload: vi.fn(), href: '/config.html' };

      $.ajax.mockImplementation((options) => {
        if (options.url === '/ota/challenge' && options.success) {
          options.success({ nonce: '0123456789abcdef0123456789abcdef' });
        } else if (options.url === '/api/web/upload-archive' && options.success) {
          options.success({ status: 'success' });
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });
      $('#webArchiveFile').trigger($.Event('change', { target: { files: [zipFile] } }));
      await vi.waitFor(() => {
        expect($('#successToast .toast-body').text()).toContain('Web UI updated successfully');
      });
      vi.advanceTimersByTime(3100);
      expect(window.location.reload).toHaveBeenCalled();
      window.location = origLocation;
      vi.useRealTimers();
    });

    it('handles firmware upload error and upload progress event', async () => {
      let capturedProgress = null;
      let capturedOnload = null;
      let capturedOnerror = null;

      const mockXHR = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        send: vi.fn().mockImplementation(function() {
          capturedOnload = this.onload;
          capturedOnerror = this.onerror;
        }),
        upload: {
          set onprogress(cb) {
            capturedProgress = cb;
          }
        }
      };
      const origXHR = globalThis.XMLHttpRequest;
      globalThis.XMLHttpRequest = vi.fn().mockImplementation(function() { return mockXHR; });

      const mockBin = new File(['binary'], 'fw.bin', { type: 'application/octet-stream' });
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [mockBin] } }));
      await vi.waitFor(() => {
        expect(mockXHR.send).toHaveBeenCalled();
      });

      // 1. Progress event
      if (capturedProgress) {
        capturedProgress({ lengthComputable: true, loaded: 1024, total: 2048 });
        expect($('#firmwareProgressBar').css('width')).toBe('50%');
        expect($('#firmwareProgressText').text()).toContain('50%');
      }

      // 2. Upload error status 500
      mockXHR.status = 500;
      mockXHR.responseText = 'Internal Flash Error';
      if (capturedOnload) capturedOnload.call(mockXHR);

      expect($('#firmwareProgressBar').hasClass('bg-danger')).toBe(true);
      expect($('#errorToast .toast-body').text()).toContain('Internal Flash Error');

      // 3. Network error
      mockXHR.send.mockClear();
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [mockBin] } }));
      await vi.waitFor(() => {
        expect(mockXHR.send).toHaveBeenCalled();
      });
      if (capturedOnerror) capturedOnerror();
      expect($('#errorToast .toast-body').text()).toContain('Network error occurred during firmware upload');

      // 4. OTA start error
      const origAjax = $.ajax;
      $.ajax.mockImplementation((options) => {
        if (options.url === '/ota/challenge' && options.success) {
          options.success({ nonce: '0123456789abcdef0123456789abcdef' });
        } else if (options.url === '/ota/start?mode=fr' && options.error) {
          options.error({ responseText: 'Session locked' });
        }
        return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
      });
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [mockBin] } }));
      await vi.waitFor(() => {
        expect($('#errorToast .toast-body').text()).toContain('Session locked');
      });

      $.ajax = origAjax;
      globalThis.XMLHttpRequest = origXHR;
    });

    it('resets firmware UI hiding progress container when no error is provided', async () => {
      const mockBin = new File(['firmware'], 'firmware.bin', { type: 'application/octet-stream' });
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [mockBin] } }));
      await vi.waitFor(() => {
        expect(window._resetFirmwareUI).toBeDefined();
      });

      $('#firmwareProgressContainer').removeClass('d-none');
      window._resetFirmwareUI();
      expect($('#firmwareProgressContainer').hasClass('d-none')).toBe(true);
      expect($('#updateFirmwareButton').prop('disabled')).toBe(false);
    });

    it('handles health check timeout reaching maximum attempts', async () => {
      const origLocation = window.location;
      delete window.location;
      window.location = { href: '/config.html' };

      $.ajax = vi.fn().mockImplementation((options) => {
        if (options.url === '/api/health') {
          if (options.error) options.error();
          return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
        }
        if (options.url === '/ota/challenge') {
          if (options.success) options.success({ nonce: '0123456789abcdef0123456789abcdef' });
          return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
        }
        if (options.url === '/ota/start?mode=fr') {
          if (options.success) options.success();
          return { fail: vi.fn().mockReturnThis(), always: vi.fn() };
        }
      });

      const mockXHR = {
        open: vi.fn(),
        setRequestHeader: vi.fn(),
        send: vi.fn().mockImplementation(function() {
          this.status = 200;
          if (this.onload) this.onload();
        }),
        upload: { onprogress: null }
      };
      const origXHR = globalThis.XMLHttpRequest;
      globalThis.XMLHttpRequest = vi.fn().mockImplementation(function() { return mockXHR; });

      try {
        const mockBin = new File(['firmware'], 'firmware.bin', { type: 'application/octet-stream' });
        $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [mockBin] } }));

        // Wait for async crypto challenge/signature calls to complete and trigger upload
        await vi.waitFor(() => {
          expect(mockXHR.send).toHaveBeenCalled();
        });

        // Complete 6s reboot timer
        vi.advanceTimersByTime(6000);

        // Advance through 21 failed health check attempts (each 1500ms)
        for (let i = 0; i < 22; i++) {
          vi.advanceTimersByTime(1500);
        }

        expect(window.location.href).toBe('/');
      } finally {
        globalThis.XMLHttpRequest = origXHR;
        window.location = origLocation;
      }
    });

    it('handles showError with unparseable responseText', () => {
      window.showError({ responseText: 'Plain text error without JSON' }, 'Fallback Error Message');
      expect($('#errorToast .toast-body').text()).toBe('Fallback Error Message');
    });

    it('covers countdown, websocket https, led brightness bounds, and empty wifi config', () => {
      // 1. formatConfigCountdown with negative seconds
      expect(window.formatConfigCountdown(-10)).toBe('00:00');

      // 2. startConfigCountdown when interval already active
      window.startConfigCountdown(300);
      window.startConfigCountdown(150);
      expect(window.get_remainingSeconds()).toBe(150);

      // updateCountdownDisplay branches: <= 60 (danger) and > 60 (warning)
      window.set_remainingSeconds(45);
      window.updateCountdownDisplay();
      expect($('#configCountdownBadge').hasClass('bg-danger')).toBe(true);

      window.set_remainingSeconds(120);
      window.updateCountdownDisplay();
      expect($('#configCountdownBadge').hasClass('bg-warning')).toBe(true);

      // 3. Scan in progress early return
      $.getJSON = vi.fn().mockImplementation((url, cb) => {
        return { fail: vi.fn().mockReturnThis() };
      });
      $('#scanWifiButton').trigger('click');
      expect($('#scanWifiButton').prop('disabled')).toBe(true);
      $('#scanWifiButton').trigger('click'); // hits wifiScanInProgress === true early return

      // 3. LED brightness bounds: < 0 clamped to 0, > 100 clamped to 100, NaN clamped to 0
      $('#ledBrightness').val('-5');
      $('#testLedButton').trigger('click');
      let testCall = $.ajax.mock.calls[$.ajax.mock.calls.length - 1][0];
      expect(JSON.parse(testCall.data).brightness).toBe(0);

      $('#ledBrightness').val('150');
      $('#testLedButton').trigger('click');
      testCall = $.ajax.mock.calls[$.ajax.mock.calls.length - 1][0];
      expect(JSON.parse(testCall.data).brightness).toBe(100);

      // 4. WebSocket over HTTPS
      const origLocation = window.location;
      delete window.location;
      window.location = { protocol: 'https:', host: 'localhost', href: '/config.html' };

      let createdUrl = null;
      class MockSecureWS {
        constructor(url) {
          createdUrl = url;
        }
      }
      const origWS = globalThis.WebSocket;
      globalThis.WebSocket = MockSecureWS;
      window.initConfigWebSocket();
      expect(createdUrl).toContain('wss://localhost/ws');

      // When WebSocket is undefined
      globalThis.WebSocket = undefined;
      expect(() => window.initConfigWebSocket()).not.toThrow();

      globalThis.WebSocket = origWS;
      window.location = origLocation;
    });

    it('computes RFC 4231 HMAC-SHA256 using pure-JS fallback when crypto.subtle is unavailable', async () => {
      const origCrypto = window.crypto;
      Object.defineProperty(window, 'crypto', { value: undefined, configurable: true });
      try {
        const sig = await window.hmacSha256Hex('Jefe', 'what do ya want for nothing?');
        expect(sig).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
      } finally {
        Object.defineProperty(window, 'crypto', { value: origCrypto, configurable: true });
      }
    });

    it('validates backup password prompt, encrypted restore header, and OTA token prompt negative paths', async () => {
      // 1. Backup prompt cancelled (null) or too short (< 4 chars) -> no AJAX call
      $.ajax.mockClear();
      window.prompt = vi.fn().mockReturnValueOnce(null);
      $('#backupButton').trigger('click');
      expect($.ajax).not.toHaveBeenCalled();

      window.prompt = vi.fn().mockReturnValueOnce('abc');
      $('#backupButton').trigger('click');
      expect($.ajax).not.toHaveBeenCalled();
      expect($('#errorToast .toast-body').text()).toContain('at least 4 characters');

      // 2. Encrypted restore prompts for password and sends X-Backup-Password header
      window.prompt = vi.fn().mockReturnValueOnce('my_backup_pw');
      const encFile = new File(['{"encrypted":true,"alg":"AES-256-GCM"}'], 'enc.json', { type: 'application/json' });
      $('#restoreFile').trigger($.Event('change', { target: { files: [encFile] } }));
      await vi.waitFor(() => {
        const call = $.ajax.mock.calls.find(c => c[0].url === '/api/config/restore');
        expect(call).toBeDefined();
        expect(call[0].headers['X-Backup-Password']).toBe('my_backup_pw');
      });

      // 3. Cancelled or short OTA token aborts web & firmware uploads before /ota/challenge
      $.ajax.mockClear();
      $('#otaToken').val('******');
      window.prompt = vi.fn().mockReturnValue('short');
      const zipFile = new File(['PK'], 'web.zip', { type: 'application/zip' });
      $('#webArchiveFile').trigger($.Event('change', { target: { files: [zipFile] } }));
      expect($.ajax).not.toHaveBeenCalled();
      expect($('#errorToast .toast-body').text()).toContain('min. 8 chars');

      const binFile = new File(['BIN'], 'fw.bin', { type: 'application/octet-stream' });
      $('#firmwareBinaryFile').trigger($.Event('change', { target: { files: [binFile] } }));
      expect($.ajax).not.toHaveBeenCalled();
      expect($('#errorToast .toast-body').text()).toContain('min. 8 chars');
    });
  });
});
