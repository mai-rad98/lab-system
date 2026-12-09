import { Alert, Anchor, Button, PasswordInput, Stack } from '@mantine/core';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/client';
import { AuthCard } from '../../components/AuthCard';
import { applyApiError } from '../../components/formError';
import { newPasswordForm, PASSWORD_HINT, type NewPasswordForm } from './AcceptInvitePage';

export function ResetPasswordPage() {
  const token = useSearchParams()[0].get('token') ?? '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : 'This reset link is incomplete. Open the link from your email again.',
  );
  const { register, handleSubmit, formState } = useForm<NewPasswordForm>({
    resolver: zodResolver(newPasswordForm),
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setError(null);
    try {
      await api('/auth/reset-password', { method: 'POST', json: { token, password } });
      setDone(true);
    } catch (err) {
      setError(applyApiError(err));
    }
  });

  if (done) {
    return (
      <AuthCard title="Password updated">
        <Stack>
          <Alert color="teal" variant="light">
            Your password has been changed and you have been signed out of other devices.
          </Alert>
          <Button component={Link} to="/login" color="teal">
            Log in
          </Button>
        </Stack>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <PasswordInput
            label="New password"
            description={PASSWORD_HINT}
            autoComplete="new-password"
            {...register('password')}
            error={formState.errors.password?.message}
          />
          <PasswordInput
            label="Confirm password"
            autoComplete="new-password"
            {...register('confirm')}
            error={formState.errors.confirm?.message}
          />
          <Button
            type="submit"
            color="teal"
            loading={formState.isSubmitting}
            disabled={!token}
            fullWidth
          >
            Update password
          </Button>
          <Anchor component={Link} to="/login" size="sm" ta="center">
            Back to log in
          </Anchor>
        </Stack>
      </form>
    </AuthCard>
  );
}
