const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();

// Render'ın dinamik port ataması için process.env.PORT kullanımı şarttır
const PORT = process.env.PORT || 3000; 
const LISTEN_IP = '0.0.0.0'; // Dış dünyadan erişim için tüm IP'leri dinler

app.use(express.json());
app.use(express.static('public'));

const CONFIG_PATH = path.join(__dirname, 'config.json');

// Güvenli Dosya Okuma Fonksiyonu
const readConfig = () => {
    if (!fs.existsSync(CONFIG_PATH)) {
        fs.writeFileSync(CONFIG_PATH, JSON.stringify({ inbounds: [] }, null, 2));
    }
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
};

// Güvenli Dosya Yazma Fonksiyonu
const writeConfig = (config) => {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
};

// 1. TÜM PANEL VERİLERİNİ GETİRİR VE DİNAMİK LİNKLERİ ÜRETİR
app.get('/api/panel-data', (req, res) => {
    try {
        const config = readConfig();
        let inboundsList = [];
        let clientsList = [];
        
        // Render veya Local adresi dinamik olarak yakalar
        const hostWithPort = req.headers.host || 'localhost';
        const currentHost = hostWithPort.split(':')[0]; 

        if (config.inbounds) {
            config.inbounds.forEach(inbound => {
                const protocol = inbound.protocol.toLowerCase();
                
                inboundsList.push({
                    tag: inbound.tag || 'isimsiz',
                    port: inbound.port,
                    protocol: protocol.toUpperCase(),
                    network: inbound.streamSettings?.network || 'tcp',
                    security: inbound.streamSettings?.security || 'none'
                });

                if (inbound.settings && inbound.settings.clients) {
                    inbound.settings.clients.forEach(client => {
                        const clientKey = client.id || client.password || '';
                        let shareLink = '';

                        // Protokol tipine göre v2ray/Nekobox uyumlu abonelik linki üretimi
                        if (protocol === 'vless') {
                            shareLink = `vless://${clientKey}@${currentHost}:${inbound.port}?encryption=none&security=none&type=${inbound.streamSettings?.network || 'tcp'}#${client.email}`;
                        } else if (protocol === 'trojan') {
                            shareLink = `trojan://${clientKey}@${currentHost}:${inbound.port}?security=none&type=${inbound.streamSettings?.network || 'tcp'}#${client.email}`;
                        } else if (protocol === 'vmess') {
                            const vmessJson = {
                                v: "2", ps: client.email, add: currentHost, port: inbound.port,
                                id: clientKey, aid: "0", scy: "auto", net: inbound.streamSettings?.network || "tcp",
                                type: "none", host: "", path: "", tls: "", sni: ""
                            };
                            shareLink = 'vmess://' + Buffer.from(JSON.stringify(vmessJson)).toString('base64');
                        }

                        clientsList.push({
                            email: client.email || 'isimsiz_user',
                            id: clientKey,
                            protocol: protocol.toUpperCase(),
                            inboundTag: inbound.tag || inbound.port,
                            total: client.total ? (client.total / (1024*1024*1024)).toFixed(0) + ' GB' : 'Sınırsız',
                            link: shareLink
                        });
                    });
                }
            });
        }
        res.json({ inbounds: inboundsList, clients: clientsList });
    } catch (err) {
        res.status(500).json({ error: 'Config okunurken hata oluştu.' });
    }
});

// 2. YENİ GİRİŞ NOKTASI (INBOUND) EKLEME ROTASI
app.post('/