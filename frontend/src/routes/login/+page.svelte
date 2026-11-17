<script lang="ts">
	import ErrorMessage from '#lib/ErrorMessage.svelte';
	import { goto } from '$app/navigation';
	import { url } from '#lib/base.js';
	import { login } from '#lib/api/auth.js';
	import { isInitialized } from '#lib/api/setup.js';
	import { t } from '#lib/i18n.svelte.js';
	import { clearUserData } from '#lib/pwa.js';
	import { onTotpInput, rules } from '#lib/validation.js';

	let username = $state('');
	let password = $state('');
	let totpCode = $state('');
	let error = $state<unknown>(null);
	let busy = $state(false);

	$effect(() => {
		isInitialized().then((ok) => {
			if (!ok) goto(url('/setup'), { replace: true });
		});
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		error = null;
		try {
			await login({ username, password, totp_code: totpCode });
			await clearUserData(); // nothing cached from a previous user
			goto(url('/'), { replace: true });
		} catch (e) {
			error = e;
			totpCode = '';
		} finally {
			busy = false;
		}
	}
</script>

<main class="card">
	<h1>{t('login.title')}</h1>
	<form onsubmit={submit}>
		<label>
			{t('common.username')}
			<input
				bind:value={username}
				autocomplete="username"
				autocapitalize="none"
				autocorrect="off"
				spellcheck="false"
				maxlength={rules.username.max_length}
				required
			/>
		</label>
		<label>
			{t('common.password')}
			<input
				type="password"
				bind:value={password}
				autocomplete="current-password"
				maxlength={rules.password.max_length}
				required
			/>
		</label>
		<label>
			{t('common.totp_code')}
			<input
				value={totpCode}
				oninput={(e) => (totpCode = onTotpInput(e))}
				inputmode="numeric"
				autocomplete="one-time-code"
				minlength={rules.totp_code.min_length}
				pattern={rules.totp_code.pattern}
				placeholder="123456"
			/>
		</label>
		<ErrorMessage {error} />
		<button disabled={busy}>{busy ? t('login.busy') : t('login.submit')}</button>
	</form>
</main>
