import { createEmailWebhookHandler } from '@lovable.dev/email-js'
import { createFileRoute } from '@tanstack/react-router'

// Terminal email outcomes (bounce, complaint, unsubscribe) delivered by
// Lovable's managed email delivery. These writes are notification-only: the
// platform already blocks suppressed recipients at send time.
async function record(
  eventId: string,
  recipient: string,
  messageId: string | null,
  reason: 'bounce' | 'complaint' | 'unsubscribe',
  logStatus: 'bounced' | 'complained' | 'suppressed',
  message: string
) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
  const email = recipient.toLowerCase()

  const { error: suppressError } = await supabaseAdmin
    .from('suppressed_emails')
    .upsert({ email, reason, metadata: null }, { onConflict: 'email' })

  if (suppressError) {
    console.error('Failed to upsert suppressed email', {
      event_id: eventId,
      code: suppressError.code,
      message: suppressError.message,
    })
    throw new Error('Failed to write suppression')
  }

  const { error: logError } = await supabaseAdmin.from('email_send_log').insert({
    message_id: messageId,
    template_name: 'system',
    recipient_email: email,
    status: logStatus,
    error_message: message,
    metadata: null,
  })

  if (logError) {
    console.error('Failed to insert email_send_log', {
      event_id: eventId,
      code: logError.code,
      message: logError.message,
    })
    throw new Error('Failed to write email send log')
  }
}

export const Route = createFileRoute('/lovable/email/events')({
  server: {
    handlers: {
      // The SDK handler verifies the signature before any of these run.
      POST: ({ request }) => {
        const handler = createEmailWebhookHandler({
          apiKey: process.env['LOVABLE_API_KEY']!,
          on: {
            'email.bounced': (event) =>
              record(
                event.event_id,
                event.data.recipient,
                event.data.message_id ?? null,
                'bounce',
                'bounced',
                'Permanent bounce — email address is invalid or rejected'
              ),
            'email.complaint': (event) =>
              record(
                event.event_id,
                event.data.recipient,
                event.data.message_id ?? null,
                'complaint',
                'complained',
                'Spam complaint — recipient marked email as spam'
              ),
            'email.unsubscribed': (event) =>
              record(
                event.event_id,
                event.data.recipient,
                event.data.message_id ?? null,
                'unsubscribe',
                'suppressed',
                'Recipient unsubscribed'
              ),
          },
        })
        return handler(request)
      },
    },
  },
})
