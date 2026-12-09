import { Alert, Button, PasswordInput, Stack } from '@mantine/core';
import { zodResolver } from '@hookform/resolvers/zod';
import { password, type AuthResponse } from '@lab/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { api } from '../../api/client';
import { useAuth } from '../../app/auth';
import { HOME_BY_ROLE } from '../../app/navigation';
import { AuthCard } from '../../components/AuthCard';
import { applyApiError } from '../../components/formError';

export const newPasswordForm = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });
export type NewPasswordForm = z.infer<typeof newPasswordForm>;

export const PASSWORD_HINT = 'At least 10 characters, with a letter and a number';

export function AcceptInvitePage() {
  const token = useSearchParams()[0].get('token') ?? '';
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(
    token ? null : 'This invite link is incomplete. Open the link from your email again.',
  );
  const { register, handleSubmit, formState } = useForm<NewPasswordForm>({
    resolver: zodResolver(newPasswordForm),
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setError(null);
    try {
      const session = await api<AuthResponse>('/auth/accept-invite', {
        method: 'POST',
        json: { token, password },
      });
      setSession(session);
      navigate(HOME_BY_ROLE[session.user.role], { replace: true });
    } catch (err) {
      setError(applyApiError(err));
    }
  });

  return (
    <AuthCard title="Set up your account" subtitle="Choose a password to activate your account.">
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
            Activate account
          </Button>
        </Stack>
      </form>
    </AuthCard>
  );
}
