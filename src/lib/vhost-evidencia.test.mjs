import test from 'node:test';
import assert from 'node:assert';
import { ehEvidencia } from './vhost-evidencia.ts';

const r = (metodo, caminho, estado) => ehEvidencia({ metodo, caminho, estado });

test('só conta como acesso o que exige login verdadeiro', () => {
  for (const p of ['/wp-admin/install.php', '/wp-admin/upgrade.php?step=1', '//wp-admin/setup-config.php', '/wp-admin/maint/repair.php']) assert.equal(r('GET', p, 200), false, p);
  assert.equal(r('POST', '/wp-login.php?action=lostpassword', 302), false);
  assert.equal(r('POST', '/wp-login.php?action=postpass', 302), false);
  assert.equal(r('POST', '/wp-login.php', 200), false);
  assert.equal(r('GET', '/wp-admin/', 302), false);
  assert.equal(r('POST', '/wp-login.php', 302), true);
  assert.equal(r('GET', '/wp-admin/edit.php', 200), true);
});
