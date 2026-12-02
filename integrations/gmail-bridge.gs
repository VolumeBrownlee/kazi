/**
 * Kazi Gmail bridge
 * -----------------
 * Sends only the Gmail messages you label "Kazi" to your private Kazi inbox.
 * Kazi never gets your Google password, OAuth token or mailbox access. This
 * script runs in your own Google account, so you can read every line here.
 *
 * Setup
 * 1. In Kazi: Settings -> Email capture -> Create private inbox, then copy the token.
 * 2. Go to https://script.google.com/home/projects/create and paste this file.
 * 3. Project Settings -> Script Properties, add:
 *      KAZI_URL   = https://your-kazi.example
 *      KAZI_TOKEN = kzi_...
 *    Optional: KAZI_LABEL = Kazi (the Gmail label to watch).
 * 4. Run setup() once and approve the Gmail permission prompt.
 * 5. Create a Gmail filter that labels job alerts "Kazi".
 * 6. In Kazi, open Settings -> Email capture and tap Check email.
 *
 * The trigger checks every 15 minutes. It stops after the first rejected
 * message so a bad token or a paused deployment does not burn your quota.
 */

var DEFAULT_LABEL = 'Kazi';
var SENT_LABEL = 'Kazi/Sent';
var SENT_IDS_KEY = 'KAZI_SENT_IDS';
var MAX_SENT_IDS = 200;
var MAX_THREADS = 10;
var MAX_MESSAGES = 40;
var MAX_AGE_DAYS = 14;
var MAX_TEXT = 18000;
var MAX_HTML = 60000;

function setup() {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('KAZI_URL') || '').replace(/\/+$/, '');
  var token = String(props.getProperty('KAZI_TOKEN') || '');

  if (!/^https?:\/\//i.test(url)) {
    throw new Error('Set KAZI_URL in Project Settings -> Script Properties to your Kazi address, for example https://kazi.example.com');
  }
  if (!/^kzi_[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error('Set KAZI_TOKEN in Project Settings -> Script Properties to the token from Kazi Settings -> Email capture.');
  }

  getLabel_(labelName_());
  getLabel_(SENT_LABEL);
  removeTriggers_();
  ScriptApp.newTrigger('sendLabeledMail').timeBased().everyMinutes(15).create();
  Logger.log('Kazi bridge ready. Label job alerts "%s" and the trigger will send them every 15 minutes.', labelName_());
}

function sendLabeledMail() {
  var props = PropertiesService.getScriptProperties();
  var base = String(props.getProperty('KAZI_URL') || '').replace(/\/+$/, '');
  var token = String(props.getProperty('KAZI_TOKEN') || '');
  if (!base || !token) throw new Error('Add KAZI_URL and KAZI_TOKEN to Script Properties, then run setup().');

  var label = labelName_();
  var query = 'label:"' + label.replace(/"/g, '') + '" -label:"' + SENT_LABEL + '" newer_than:14d';
  var threads = GmailApp.search(query, 0, MAX_THREADS);
  var sentIds = sentMessageIds_(props);
  var cutoff = Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  var sent = 0;
  var skipped = 0;
  var failed = 0;

  for (var i = 0; i < threads.length; i++) {
    var thread = threads[i];
    var messages = thread.getMessages();

    // Only start a thread when every message fits in this run. A partial
    // thread would be resent next time because Gmail labels whole threads.
    if (messages.length > MAX_MESSAGES - sent) break;

    var threadOk = true;

    for (var j = 0; j < messages.length; j++) {
      var message = messages[j];
      var messageId = message.getId();
      if (sentIds.indexOf(messageId) !== -1) {
        skipped += 1;
        continue;
      }

      if (message.getDate().getTime() < cutoff) {
        skipped += 1;
        continue;
      }

      var text = String(message.getPlainBody() || '');
      var html = String(message.getBody() || '');
      if (!text.trim() && !html.trim()) {
        skipped += 1;
        continue;
      }

      var payload = {
        subject: message.getSubject() || '(no subject)',
        from: message.getFrom() || '',
        text: text.slice(0, MAX_TEXT),
        html: html.slice(0, MAX_HTML),
        receivedAt: message.getDate().toISOString()
      };

      var response = UrlFetchApp.fetch(base + '/api/inbox', {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      var code = response.getResponseCode();

      if (code === 200 || code === 201) {
        sent += 1;
        sentIds.push(messageId);
        sentIds = sentIds.slice(-MAX_SENT_IDS);
        props.setProperty(SENT_IDS_KEY, JSON.stringify(sentIds));
      } else {
        failed += 1;
        threadOk = false;
        Logger.log('Kazi rejected a message: %s %s', code, String(response.getContentText() || '').slice(0, 200));
        break;
      }
    }

    if (threadOk) {
      thread.addLabel(getLabel_(SENT_LABEL));
    } else {
      break;
    }
  }

  Logger.log('Kazi bridge finished: %s sent, %s skipped, %s failed.', sent, skipped, failed);
}

function testConnection() {
  var props = PropertiesService.getScriptProperties();
  var base = String(props.getProperty('KAZI_URL') || '').replace(/\/+$/, '');
  var token = String(props.getProperty('KAZI_TOKEN') || '');
  if (!base || !token) throw new Error('Add KAZI_URL and KAZI_TOKEN to Script Properties first.');

  var response = UrlFetchApp.fetch(base + '/api/inbox', {
    method: 'get',
    headers: { Authorization: 'Bearer ' + token },
    muteHttpExceptions: true
  });
  var code = response.getResponseCode();
  if (code !== 200) {
    throw new Error('Kazi answered ' + code + ': ' + String(response.getContentText() || '').slice(0, 200));
  }
  var body = JSON.parse(response.getContentText() || '{}');
  Logger.log('Kazi inbox reachable. %s email(s) waiting.', body.count || 0);
}

function stopBridge() {
  removeTriggers_();
  Logger.log('Kazi bridge trigger removed. Existing labels and email are unchanged.');
}

function labelName_() {
  return PropertiesService.getScriptProperties().getProperty('KAZI_LABEL') || DEFAULT_LABEL;
}

function sentMessageIds_(props) {
  try {
    var ids = JSON.parse(props.getProperty(SENT_IDS_KEY) || '[]');
    return Array.isArray(ids) ? ids : [];
  } catch (error) {
    return [];
  }
}

function getLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function removeTriggers_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'sendLabeledMail') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}
