import { NextRequest, NextResponse } from 'next/server'
import { authenticate } from '@/lib/test-auth'
import { coursesFor } from '@/lib/self-study/server'

/** GET → { courses }: the self-study courses this student can see, for their Courses tab. */
export async function GET(request: NextRequest) {
  const auth = await authenticate(request)
  if (!auth.ok) return auth.response
  return NextResponse.json({ courses: await coursesFor(auth.supabase, auth.user) })
}
