import { NextResponse } from 'next/server';
import {createServerClientFromCookies} from '@zeal/database/server';
import {NotificationService} from '@/lib/notifications/service';
import {withErrorHandler, AppError} from '@/lib/errors';
import { resolveEffectiveUser, isReadOnlyMutationBlocked } from '@/lib/auth/impersonation-server';

export const POST = withErrorHandler(async () => {
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');

  const callerRole = (user.app_metadata as { role?: string } | undefined)?.role ?? null;
  const identity = await resolveEffectiveUser(user.id, callerRole);
  if (identity.status === 'unavailable') {
    return NextResponse.json({ error: 'Impersonation service unavailable' }, { status: 503 });
  }
  if (isReadOnlyMutationBlocked(identity, 'POST')) {
    return NextResponse.json(
      { error: 'Read-only impersonation cannot modify data', code: 'IMPERSONATION_READ_ONLY' },
      { status: 403 },
    );
  }

  await NotificationService.markAllAsRead(identity.effectiveUserId);
  return NextResponse.json({ success: true });
});
