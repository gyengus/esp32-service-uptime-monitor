let configCountdownInterval = null;
let remainingSeconds = 0;
let ws = null;

function formatConfigCountdown(totalSecs) {
    if (isNaN(totalSecs) || totalSecs <= 0) return '00:00';
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateCountdownDisplay() {
    if (remainingSeconds <= 0) {
        onConfigExpired();
        return;
    }
    $('#configCountdownTime').text(formatConfigCountdown(remainingSeconds));
    if (remainingSeconds <= 60) {
        $('#configCountdownBadge').removeClass('bg-warning text-dark').addClass('bg-danger text-white');
    } else {
        $('#configCountdownBadge').removeClass('bg-danger text-white').addClass('bg-warning text-dark');
    }
}

function startConfigCountdown(seconds) {
    if (seconds <= 0) {
        onConfigExpired();
        return;
    }
    remainingSeconds = seconds;
    $('#configCountdownBadge').removeClass('d-none').addClass('d-flex');
    updateCountdownDisplay();

    if (configCountdownInterval) {
        clearInterval(configCountdownInterval);
        configCountdownInterval = null;
    }
    configCountdownInterval = setInterval(function() {
        if (remainingSeconds > 0) {
            remainingSeconds--;
            updateCountdownDisplay();
        } else {
            clearInterval(configCountdownInterval);
            configCountdownInterval = null;
            onConfigExpired();
        }
    }, 1000);
}

function onConfigExpired() {
    if (configCountdownInterval) {
        clearInterval(configCountdownInterval);
        configCountdownInterval = null;
    }
    remainingSeconds = 0;
    $('#configCountdownBadge').removeClass('bg-warning text-dark').addClass('bg-danger text-white');
    $('#configCountdownTime').text('00:00');
    $('#configExpiredAlert').removeClass('d-none');
    $('#configForm :input').prop('disabled', true);
    setTimeout(function() {
        if (typeof window !== 'undefined' && window.location) {
            window.location.href = '/';
        }
    }, 3000);
}

function initConfigWebSocket() {
    if (typeof WebSocket === 'undefined') return;
    try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        ws = new WebSocket(wsUrl);
        ws.onmessage = function(event) {
            try {
                const msg = JSON.parse(event.data);
                const sysData = (msg.type === 'sysinfo') ? msg.data : ((msg.type === 'init') ? msg.sysinfo : null);
                if (sysData) {
                    if (sysData.configEnabled === false) {
                        onConfigExpired();
                    } else if (sysData.configTimeoutRemaining !== undefined && sysData.configTimeoutRemaining > 0) {
                        remainingSeconds = sysData.configTimeoutRemaining;
                        updateCountdownDisplay();
                    }
                }
            } catch (e) {}
        };
    } catch (e) {}
}

$.when($.ready).then(function() {
    var wifiScanInProgress = false;
    initConfigWebSocket();

    // Get current configuration from the server
    $.ajax({
        type: 'GET',
        url: '/api/config',
        dataType: "json",
        success: function(config) {
            $('#wifiSSID').val(config.wifiSSID);
            $('#wifiPassword').val(config.wifiPassword);
            $('#sntpServer').val(config.sntpServer);
            $('#offsetHours').val(config.offsetHours);
            $('#checkInterval').val(config.checkInterval);
            $('#discordWebhookURL').val(config.discordWebhookURL);
            $('#hostname').val(config.hostname);
            $('#otaToken').val(config.otaToken || '');
            let ledBrightness = (config.ledBrightness !== undefined) ? config.ledBrightness : 50;
            $('#ledBrightness').val(ledBrightness);
            $('#ledBrightnessVal').text(ledBrightness + '%');

            if (config.wifiSSID != "") {
                $('#factoryResetRow').show();
                $('#backupRow').show();
            }

            if (config.configTimeoutRemaining !== undefined && config.configTimeoutRemaining > 0) {
                startConfigCountdown(config.configTimeoutRemaining);
            } else if (config.configEnabled === true) {
                startConfigCountdown(600);
            }
        },
        error: function(xhr, status, error) {
            showError(xhr, "Can't fetch configuration");
            if (xhr.status === 403) {
                onConfigExpired();
            }
        }
    });

    // Handle save button click
    $('#saveButton').on('click', function(event) {
        $(this).prop('disabled', true);
        event.preventDefault();

        const otaTokenVal = $('#otaToken').val() || '';
        if (otaTokenVal.length > 0 && otaTokenVal !== '******' && otaTokenVal.length < 8) {
            $('#otaToken')[0].setCustomValidity('OTA token must be at least 8 characters long');
        } else {
            $('#otaToken')[0].setCustomValidity('');
        }

        $('#configForm').addClass('was-validated');
        if (!$('#configForm')[0].checkValidity()) {
            $(this).prop('disabled', false);
            return;
        }
        var data = JSON.stringify({
            wifiSSID: $('#wifiSSID').val(),
            wifiPassword: $('#wifiPassword').val(),
            sntpServer: $('#sntpServer').val(),
            offsetHours: parseInt($('#offsetHours').val()),
            checkInterval: parseInt($('#checkInterval').val()),
            discordWebhookURL: $('#discordWebhookURL').val(),
            hostname: $('#hostname').val(),
            ledBrightness: parseInt($('#ledBrightness').val()),
            otaToken: $('#otaToken').val()
        });
        $.ajax({
            type: 'POST',
            url: '/api/config',
            data: data,
            contentType: 'application/json',
            success: function(response) {
                $('html, body').animate({ scrollTop: 0 }, 100);
                showSuccess('Configuration saved successfully.' + (response.restarting ? ' The device will restart.' : ''));
                $('#saveButton').prop('disabled', false);
            },
            error: function(xhr, status, error) {
                showError(xhr, "Can't save configuration");
                $('#saveButton').prop('disabled', false);
            }
        });
    });

    $('#scanWifiButton').on('click', function() {
        if (wifiScanInProgress) {
            return;
        }
        wifiScanInProgress = true;
        let $btn = $(this);
        let $spinner = $('#btnSpinner');
        let $text = $('#btnText');

        $btn.prop('disabled', true);
        $spinner.removeClass('d-none');
        $text.text('Scanning');

        let container = $('#wifiNetworksContainer');
        container.fadeOut();
        container.empty();
        let tries = 0;
        const pollScan = () => {
            tries++;
            if (tries > 20) {
                finalizeScan();
                return;
            }
            $.getJSON('/api/wifiscan', function(data) {
                if (data.status === 'scanning' || data.status === 'in progress') {
                    setTimeout(pollScan, 1000);
                    return;
                } else if (data.status === 'done') {
                    let networks = data.networks || [];
                    let uniqueNetworks = {};
                    $.each(networks, function(i, net) {
                        if (!uniqueNetworks[net.ssid] || net.rssi > uniqueNetworks[net.ssid].rssi) {
                            uniqueNetworks[net.ssid] = net;
                        }
                    });
                    let sortedNetworks = Object.values(uniqueNetworks).sort((a, b) => b.rssi - a.rssi);
                    console.log("WiFi scan results:", JSON.stringify(sortedNetworks));
                    if (sortedNetworks.length === 0) {
                        container.append('<div>No networks found</div>');
                    } else {
                        $.each(sortedNetworks, function(i, net) {
                            let signalPercent = Math.min(Math.max(2 * (net.rssi + 100), 0), 100);
                            let networkDiv = $('<div></div>').addClass('wifi-network')
                                .text(net.ssid + ' (Signal: ' + net.rssi + ' dBm, ' + signalPercent + '%)');
                            networkDiv.on('click', function() {
                                $('#wifiSSID').val(net.ssid);
                                $('#wifiPassword').focus();
                            });
                            container.append(networkDiv);
                        });
                    }
                    container.fadeIn();
                    finalizeScan();
                } else {
                    console.log("Unknown status, data: " + JSON.stringify(data));
                    finalizeScan();
                }
            }).fail(function() {
                setTimeout(pollScan, 2000);
            });
        };

        const finalizeScan = () => {
            wifiScanInProgress = false;
            $btn.prop('disabled', false);
            $spinner.addClass('d-none');
            $text.text('Scan');
        }

        pollScan();
    });

    $('#testDiscordButton').on('click', function() {
        const btn = $(this);
        const icon = $("#testDiscordButtonIcon");
        const text = $("#testDiscordButtonText");
        const spinner = $('#testDiscordButtonSpinner');
        const feedback = $("#testDiscordFeedback");
        const webhook = $("#discordWebhookURL").val();

        if (!webhook) {
            showFeedback("Please enter a webhook URL first!", "text-danger");
            return;
        }

        btn.prop('disabled', true);
        text.text('Testing');
        spinner.removeClass('d-none');
        feedback.hide();

        $.post('/api/testDiscord', { url: webhook })
            .done(function(data) {
                showFeedback("Test message sent! Check your Discord channel.", "text-success");
            })
            .fail(function(xhr, status, error) {
                showFeedback(xhr.responseText, "text-danger");
            })
            .always(function() {
                btn.prop('disabled', false);
                text.text('Test');
                spinner.addClass('d-none');
            });

        function showFeedback(msg, cls) {
            feedback.text(msg).attr('class', 'form-text mt-2 ' + cls).fadeIn();
        }
    });

    $('#ledBrightness').on('input', function() {
        $('#ledBrightnessVal').text($(this).val() + '%');
    });

    $('#testLedButton').on('click', function() {
        let $btn = $(this);
        let $spinner = $('#testLedButtonSpinner');
        let $icon = $('#testLedButtonIcon');
        let $text = $('#testLedButtonText');
        let $feedback = $('#testLedFeedback');

        let brightness = parseInt($('#ledBrightness').val());
        if (isNaN(brightness) || brightness < 0) brightness = 0;
        if (brightness > 100) brightness = 100;

        $btn.prop('disabled', true);
        $spinner.removeClass('d-none');
        $icon.addClass('d-none');
        $text.text('Testing');
        $feedback.hide().removeClass('text-danger text-success');

        $.ajax({
            type: 'POST',
            url: '/api/config/test-led',
            data: JSON.stringify({ brightness: brightness, duration: 3000 }),
            contentType: 'application/json',
            success: function(response) {
                $feedback.text('LED test active (cyan, ' + brightness + '%).').addClass('text-success').fadeIn();
                setTimeout(function() {
                    $btn.prop('disabled', false);
                    $spinner.addClass('d-none');
                    $icon.removeClass('d-none');
                    $text.text('Test');
                }, 3000);
            },
            error: function(xhr, status, error) {
                showError(xhr, "Failed to start LED test");
                $btn.prop('disabled', false);
                $spinner.addClass('d-none');
                $icon.removeClass('d-none');
                $text.text('Test');
                $feedback.text('Failed to start LED test').addClass('text-danger').fadeIn();
            }
        });
    });

    $('#factoryResetButton').on('click', function() {
        $('#factoryResetConfirmModal').modal('show');
    });

    $('#confirmFactoryResetButton').on('click', function() {
        const $btn = $(this);
        if ($btn.prop('disabled')) return;
        $btn.prop('disabled', true).text('Resetting...');

        $.ajax({
            type: 'POST',
            url: '/api/config/factoryReset',
            success: function(response) {
                $('#factoryResetConfirmModal').modal('hide');
                showSuccess(response.message);
            },
            error: function(xhr, status, error) {
                $('#factoryResetConfirmModal').modal('hide');
                showError(xhr, "Factory reset failed");
            },
            complete: function() {
                $btn.prop('disabled', false).text('Factory Reset');
            }
        });
    });
});

async function hmacSha256Hex(keyStr, msgStr) {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
        const enc = new TextEncoder();
        const key = await window.crypto.subtle.importKey(
            'raw',
            enc.encode(keyStr),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sig = await window.crypto.subtle.sign('HMAC', key, enc.encode(msgStr));
        return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // Pure-JS SHA-256 + HMAC-SHA256 fallback for non-HTTPS LAN origins (e.g. http://*.local)
    const K = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    function sha256Bytes(bytes) {
        const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
        const bitLen = bytes.length * 8;
        const padLen = Math.ceil((bytes.length + 9) / 64) * 64;
        const buf = new Uint8Array(padLen);
        buf.set(bytes);
        buf[bytes.length] = 0x80;
        const dv = new DataView(buf.buffer);
        dv.setUint32(padLen - 4, bitLen >>> 0, false);
        dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
        const w = new Uint32Array(64);
        for (let off = 0; off < padLen; off += 64) {
            for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
            for (let i = 16; i < 64; i++) {
                const s0 = ((w[i-15]>>>7)|(w[i-15]<<25)) ^ ((w[i-15]>>>18)|(w[i-15]<<14)) ^ (w[i-15]>>>3);
                const s1 = ((w[i-2]>>>17)|(w[i-2]<<15)) ^ ((w[i-2]>>>19)|(w[i-2]<<13)) ^ (w[i-2]>>>10);
                w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
            }
            let [a,b,c,d,e,f,g,hh] = h;
            for (let i = 0; i < 64; i++) {
                const S1 = ((e>>>6)|(e<<26)) ^ ((e>>>11)|(e<<21)) ^ ((e>>>25)|(e<<7));
                const ch = (e & f) ^ ((~e) & g);
                const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
                const S0 = ((a>>>2)|(a<<30)) ^ ((a>>>13)|(a<<19)) ^ ((a>>>22)|(a<<10));
                const maj = (a & b) ^ (a & c) ^ (b & c);
                const t2 = (S0 + maj) >>> 0;
                hh = g; g = f; f = e; e = (d + t1) >>> 0;
                d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            h[0]=(h[0]+a)>>>0; h[1]=(h[1]+b)>>>0; h[2]=(h[2]+c)>>>0; h[3]=(h[3]+d)>>>0;
            h[4]=(h[4]+e)>>>0; h[5]=(h[5]+f)>>>0; h[6]=(h[6]+g)>>>0; h[7]=(h[7]+hh)>>>0;
        }
        const out = new Uint8Array(32);
        const outDv = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) outDv.setUint32(i * 4, h[i], false);
        return out;
    }
    const enc = new TextEncoder();
    let keyBytes = enc.encode(keyStr);
    if (keyBytes.length > 64) keyBytes = sha256Bytes(keyBytes);
    const kPad = new Uint8Array(64);
    kPad.set(keyBytes);
    const msgBytes = enc.encode(msgStr);
    const inner = new Uint8Array(64 + msgBytes.length);
    for (let i = 0; i < 64; i++) inner[i] = kPad[i] ^ 0x36;
    inner.set(msgBytes, 64);
    const innerHash = sha256Bytes(inner);
    const outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) outer[i] = kPad[i] ^ 0x5c;
    outer.set(innerHash, 64);
    const mac = sha256Bytes(outer);
    return Array.from(mac).map(b => b.toString(16).padStart(2, '0')).join('');
}

function promptOtaToken() {
    const fieldVal = ($('#otaToken').val() || '').trim();
    if (fieldVal.length >= 8 && fieldVal !== '******') {
        return fieldVal;
    }
    const entered = window.prompt('Enter your OTA upload token (min. 8 characters):');
    if (!entered || entered.trim().length < 8) {
        return null;
    }
    return entered.trim();
}

function getOtaAuthHeaders(otaToken, context, callback, onError) {
    $.ajax({
        type: 'GET',
        url: '/ota/challenge',
        cache: false,
        success: function(data) {
            const nonce = data && data.nonce ? data.nonce : '';
            if (!nonce) {
                onError('Failed to obtain OTA challenge nonce');
                return;
            }
            hmacSha256Hex(otaToken, nonce + ':' + context).then(function(sig) {
                callback({
                    'X-OTA-Nonce': nonce,
                    'X-OTA-Signature': sig
                });
            }).catch(function(err) {
                onError('Failed to compute OTA signature: ' + err);
            });
        },
        error: function(xhr) {
            onError(xhr.responseText || 'Failed to request OTA challenge');
        }
    });
}

$('#backupButton').on('click', function() {
    const password = window.prompt('Enter a password to encrypt the backup (min. 4 characters):');
    if (password === null) return;
    if (password.length < 4) {
        showToast('#errorToast', 'Backup password must be at least 4 characters');
        return;
    }

    $.ajax({
        type: 'GET',
        url: '/api/config/backup',
        headers: { 'X-Backup-Password': password },
        success: function(data) {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);

            const a = document.createElement('a');
            a.href = url;
            a.download = 'backup.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            URL.revokeObjectURL(url);

            showSuccess('Encrypted backup downloaded successfully');
        },
        error: function(xhr, status, error) {
            showError(xhr, "Backup failed");
        }
    });
});

$('#restoreButton').on('click', function() {
    $('#restoreFile').click();
});

$('#restoreFile').on('change', function(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        let headers = {};
        try {
            const parsed = JSON.parse(e.target.result);
            if (parsed && parsed.encrypted) {
                const password = window.prompt('This backup is encrypted. Enter the backup password:');
                if (password === null || password.length === 0) {
                    $('#restoreFile').val('');
                    return;
                }
                headers['X-Backup-Password'] = password;
            }
        } catch (_) {
            // Let server validate JSON
        }

        const $btn = $('#restoreButton');
        const $icon = $('#restoreIcon');
        const $text = $('#restoreText');
        const $spinner = $('#restoreSpinner');

        $btn.prop('disabled', true);
        $icon.addClass('d-none');
        $spinner.removeClass('d-none');
        $text.text('Restoring...');

        const formData = new FormData();
        formData.append('file', file);

        $.ajax({
            type: 'POST',
            url: '/api/config/restore',
            headers: headers,
            data: formData,
            processData: false,
            contentType: false,
            success: function(response) {
                showSuccess('Restore completed. The device will restart.');
            },
            error: function(xhr, status, error) {
                showError(xhr, "Restore failed");
            },
            complete: function() {
                $btn.prop('disabled', false);
                $spinner.addClass('d-none');
                $icon.removeClass('d-none');
                $text.text('Restore configuration');
                $('#restoreFile').val('');
            }
        });
    };
    reader.readAsText(file);
});

$('#updateWebButton').on('click', function() {
    $('#webArchiveFile').click();
});

$('#webArchiveFile').on('change', function(event) {
    const file = event.target.files[0];
    if (!file) return;

    const otaToken = promptOtaToken();
    if (!otaToken) {
        $('#webArchiveFile').val('');
        showToast('#errorToast', 'OTA upload token (min. 8 chars) is required');
        return;
    }

    let $btn = $('#updateWebButton');
    let $icon = $('#updateWebIcon');
    let $text = $('#updateWebText');
    let $spinner = $('#updateWebSpinner');

    $btn.prop('disabled', true);
    $icon.addClass('d-none');
    $spinner.removeClass('d-none');
    $text.text('Updating Web UI...');

    function resetWebUI() {
        $btn.prop('disabled', false);
        $spinner.addClass('d-none');
        $icon.removeClass('d-none');
        $text.text('Update Web UI (.zip)');
        $('#webArchiveFile').val('');
    }

    getOtaAuthHeaders(otaToken, 'web', function(authHeaders) {
        const formData = new FormData();
        formData.append('archive', file);

        $.ajax({
            type: 'POST',
            url: '/api/web/upload-archive',
            headers: authHeaders,
            data: formData,
            processData: false,
            contentType: false,
            success: function(response) {
                resetWebUI();
                showSuccess('Web UI updated successfully! Reloading page in 3s...');
                setTimeout(function() {
                    window.location.reload();
                }, 3000);
            },
            error: function(xhr, status, error) {
                resetWebUI();
                showError(xhr, "Web UI update failed");
            }
        });
    }, function(errMsg) {
        resetWebUI();
        showToast('#errorToast', errMsg);
    });
});

$('#updateFirmwareButton').on('click', function() {
    $('#firmwareBinaryFile').click();
});

$('#firmwareBinaryFile').on('change', function(event) {
    const file = event.target.files[0];
    if (!file) return;

    const otaToken = promptOtaToken();
    if (!otaToken) {
        $('#firmwareBinaryFile').val('');
        showToast('#errorToast', 'OTA upload token (min. 8 chars) is required');
        return;
    }

    let $btn = $('#updateFirmwareButton');
    let $icon = $('#updateFirmwareIcon');
    let $text = $('#updateFirmwareText');
    let $spinner = $('#updateFirmwareSpinner');
    let $progressContainer = $('#firmwareProgressContainer');
    let $progressBar = $('#firmwareProgressBar');
    let $progressText = $('#firmwareProgressText');

    $btn.prop('disabled', true);
    $icon.addClass('d-none');
    $spinner.removeClass('d-none');
    $text.text('Starting OTA...');
    $progressContainer.removeClass('d-none');
    $progressBar.removeClass('bg-success bg-danger').addClass('bg-warning');
    $progressBar.css('width', '0%');
    $progressText.text('0%');

    function resetFirmwareUI(errorMsg) {
        $btn.prop('disabled', false);
        $spinner.addClass('d-none');
        $icon.removeClass('d-none');
        $text.text('Update Firmware (.bin)');
        $('#firmwareBinaryFile').val('');
        if (errorMsg) {
            $progressBar.removeClass('bg-warning').addClass('bg-danger');
            showToast('#errorToast', errorMsg);
        } else {
            $progressContainer.addClass('d-none');
        }
    }
    if (typeof window !== 'undefined') {
        window._resetFirmwareUI = resetFirmwareUI;
    }

    getOtaAuthHeaders(otaToken, '', function(startAuthHeaders) {
        $.ajax({
            type: 'GET',
            url: '/ota/start?mode=fr',
            headers: startAuthHeaders,
            success: function() {
                getOtaAuthHeaders(otaToken, '', function(uploadAuthHeaders) {
                    $text.text('Uploading firmware...');

                    const formData = new FormData();
                    formData.append('file', file, file.name);

                    const xhr = new XMLHttpRequest();
                    xhr.open('POST', '/ota/upload', true);
                    Object.keys(uploadAuthHeaders).forEach(function(k) {
                        xhr.setRequestHeader(k, uploadAuthHeaders[k]);
                    });

                    if (xhr.upload) {
                        xhr.upload.onprogress = function(e) {
                            if (e.lengthComputable && e.total > 0) {
                                const percent = Math.round((e.loaded / e.total) * 100);
                                $progressBar.css('width', percent + '%');
                                $progressText.text(percent + '% (' + Math.round(e.loaded / 1024) + ' / ' + Math.round(e.total / 1024) + ' KB)');
                            }
                        };
                    }

                    xhr.onload = function() {
                        if (xhr.status === 200) {
                            $progressBar.removeClass('bg-warning bg-danger').addClass('bg-success');
                            $progressBar.css('width', '100%');
                            $progressText.text('100% - Firmware update successful!');
                            $text.text('Rebooting...');
                            showSuccess('Firmware update successful! The device is restarting...');

                            let remaining = 6;
                            $text.text('Rebooting (' + remaining + 's)...');
                            const timer = setInterval(function() {
                                remaining--;
                                if (remaining > 0) {
                                    $text.text('Rebooting (' + remaining + 's)...');
                                } else {
                                    clearInterval(timer);
                                    waitForDeviceAndRedirect();
                                }
                            }, 1000);
                        } else {
                            let errMsg = 'Firmware upload failed (status ' + xhr.status + ')';
                            if (xhr.responseText) errMsg += ': ' + xhr.responseText;
                            resetFirmwareUI(errMsg);
                        }
                    };

                    xhr.onerror = function() {
                        resetFirmwareUI('Network error occurred during firmware upload');
                    };

                    xhr.send(formData);
                }, function(errMsg) {
                    resetFirmwareUI(errMsg);
                });
            },
            error: function(xhr) {
                let msg = 'Failed to initiate OTA session';
                if (xhr.responseText) msg += ': ' + xhr.responseText;
                resetFirmwareUI(msg);
            }
        });
    }, function(errMsg) {
        resetFirmwareUI(errMsg);
    });
});

function waitForDeviceAndRedirect() {
    let attempts = 0;
    const maxAttempts = 20;
    function checkHealth() {
        attempts++;
        $('#updateFirmwareText').text('Waiting for device...');
        $.ajax({
            type: 'GET',
            url: '/api/health',
            timeout: 2000,
            cache: false,
            success: function() {
                $('#updateFirmwareText').text('Redirecting...');
                window.location.href = '/';
            },
            error: function() {
                if (attempts < maxAttempts) {
                    setTimeout(checkHealth, 1500);
                } else {
                    window.location.href = '/';
                }
            }
        });
    }
    checkHealth();
}

function showError(xhr, defaultMsg) {
    let response = defaultMsg;
    try {
        response = JSON.parse(xhr.responseText).message;
    } catch (e) {
        console.error(e);
    }
    console.error(response);
    showToast('#errorToast', response);
}

function showSuccess(msg) {
    showToast('#successToast', msg);
}

function showToast(toastId, msg) {
    const toastObj = $(toastId);
    toastObj.find('.toast-body').text(msg);
    const toast = new bootstrap.Toast(toastObj[0], { delay: 3000 });
    toast.show();
}

if (typeof window !== 'undefined') {
    window.showError = showError;
    window.showSuccess = showSuccess;
    window.showToast = showToast;
    window.formatConfigCountdown = formatConfigCountdown;
    window.startConfigCountdown = startConfigCountdown;
    window.updateCountdownDisplay = updateCountdownDisplay;
    window.onConfigExpired = onConfigExpired;
    window.get_remainingSeconds = () => remainingSeconds;
    window.set_remainingSeconds = (v) => { remainingSeconds = v; };
    window.initConfigWebSocket = initConfigWebSocket;
    window.hmacSha256Hex = hmacSha256Hex;
}
