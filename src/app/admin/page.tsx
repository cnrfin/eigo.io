'use client'

import { Suspense, useEffect, useState, useCallback, useMemo } from 'react'
import { useAuth } from '@/context/AuthContext'
import { useLanguage } from '@/context/LanguageContext'
import { Squircle } from '@squircle-js/react'
import StudentLessons from '@/components/admin/StudentLessons'
import SquircleBox from '@/components/ui/SquircleBox'
import Header from '@/components/Header'
import RatingsCard from '@/components/admin/RatingsCard'
import CustomPlanPanel from '@/components/admin/CustomPlanPanel'
import { motion, AnimatePresence } from 'framer-motion'

const ADMIN_EMAILS = ['cnrfin93@gmail.com']

type Tab = 'overview' | 'students' | 'news' | 'grading' | 'settings' | 'testing' | 'permissions'

// Per-user feature access (Permissions tab)
type FeaturePerms = {
  courses_enabled: boolean
  tests_enabled: boolean
  recordings_enabled: boolean
  transcription_enabled: boolean
  classroom_enabled: boolean
  booking_test_mode: boolean
  ai_enabled?: boolean
  bookings_enabled?: boolean
}
type PermUser = {
  id: string
  email: string | null
  display_name: string | null
  avatar_url: string | null
  customized: boolean
  permissions: FeaturePerms
}

// One pending response in the tutor grading queue.
type GradingItem = {
  response_id: string
  attempt_id: string
  student: { id: string; name: string | null } | null
  form: { id: string; title: string; track: unknown } | null
  question: {
    id: string
    prompt: string
    type: string
    skill?: string
    scoring_method: string
    max_score: number
    rubric: { name: string; criteria: unknown; max_score: number | null } | null
    passage_text: string | null
    stimulus_audio_url: string | null
    stimulus_transcript: string | null
    reference: string | null
  } | null
  submission: { text_response: string | null; transcript: string | null; audio_url: string | null }
  provisional: { score: number | null; max_score: number | null; graded_by: string | null; ai_feedback: Record<string, unknown> | null }
}

// Answer editor: view and fix a student's test responses.
type EditorOption = { id: string; label: string; content: string; is_correct: boolean }
type EditorQuestion = {
  id: string; prompt: string; question_type: string; scoring_method: string; max_score: number
  options: EditorOption[]
  response: { id: string; selected_option_ids: string[]; text_response: string; is_correct: boolean | null; score: number | null; max_score: number | null; graded_by: string | null; ai_feedback: Record<string, unknown> | null } | null
}
type EditorGroup = { id: string; passage_text: string | null; prompt: string; audio_url: string | null; questions: EditorQuestion[] }
type EditorSection = { id: string; skill: string; part_label: string | null; title: string | null; groups: EditorGroup[] }
type EditorData = {
  attempt: { id: string; status: string; submitted_at: string | null }
  student: { name: string }
  form: { title: string; track: unknown }
  sections: EditorSection[]
}

type StudentProfile = {
  id: string
  display_name: string | null
  email: string | null
  avatar_url: string | null
  minutesRemaining: number | null
  minutesPerMonth: number | null
}

type StudentProgress = {
  profile: StudentProfile & { created_at: string }
  stats: {
    totalPhrases: number
    learning: number
    reviewing: number
    mastered: number
    totalReviews: number
    dueNow: number
    avgEase: number
    totalLessons: number
    noShows?: number
    analyzedLessons: number
  }
  recentActivity: {
    id: string
    phrase_id: string
    comfort_level: string
    last_reviewed: string | null
    review_count: number
    interval_days: number
    ease_factor: number
    next_review_at: string
    phrase: { id: string; phrase_en: string; category: string; translation_ja: string } | null
  }[]
  cards: {
    id: string
    comfort_level: string
    review_count: number
    interval_days: number
    next_review_at: string
    last_reviewed: string | null
    phrase: { id: string; phrase_en: string; example_en: string; translation_ja: string; explanation_en: string; category: string } | null
  }[]
  summaries: {
    id: string
    summary_en: string
    summary_ja: string
    key_topics: string[]
    mistake_patterns: { type: string; example_student: string; correction: string; explanation_en: string; explanation_ja: string }[]
    created_at: string
    booking: { id: string; date: string; start_time: string; duration_minutes: number } | null
  }[]
  bookings: { id: string; date: string; start_time: string; duration_minutes: number; status: string }[]
}

type NewsItem = {
  id: string
  date: string
  title_ja: string
  title_en: string
  content_ja: string
  content_en: string
  published: boolean
}

type AdminLesson = {
  id: string
  date: string
  start_time: string
  duration_minutes: number
  status: string
  user_id: string
  whereby_room_url: string | null
  whereby_host_url: string | null
  /** pilot student: the lesson opens in the eigo classroom */
  classroom_enabled?: boolean
  profiles: { display_name: string | null; email: string | null } | null
}

type Stats = {
  activeStudents: number
  upcomingLessons: number
  completedLessons: number
  noShowLessons?: number
  totalUsers: number
}

type TimeWindow = { open: number; close: number }

type Settings = {
  time_windows: TimeWindow[]
  booking_buffer_hours: number
}

// ─── Stat Card ───
function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <SquircleBox cornerRadius={14} className="p-5 flex-1 min-w-[140px]" style={{ background: 'var(--surface)' }}>
      <p className="text-sm mb-1" style={{ color: 'var(--text-muted)' }}>{label}</p>
      <p className="text-3xl font-bold" style={{ color: 'var(--text)' }}>{value}</p>
    </SquircleBox>
  )
}

// ─── News Editor ───
function NewsEditor({
  item, onSave, onDelete, onCancel,
}: {
  item: NewsItem | null
  onSave: (data: Partial<NewsItem>) => Promise<void>
  onDelete?: () => Promise<void>
  onCancel: () => void
}) {
  const [date, setDate] = useState(item?.date || new Date().toISOString().split('T')[0])
  const [titleJa, setTitleJa] = useState(item?.title_ja || '')
  const [titleEn, setTitleEn] = useState(item?.title_en || '')
  const [contentJa, setContentJa] = useState(item?.content_ja || '')
  const [contentEn, setContentEn] = useState(item?.content_en || '')
  const [published, setPublished] = useState(item?.published ?? false)
  const [saving, setSaving] = useState(false)
  const [lang, setLang] = useState<'both' | 'ja' | 'en'>('both')

  const handleSave = async () => {
    setSaving(true)
    await onSave({
      ...(item && { id: item.id }),
      date,
      title_ja: titleJa,
      title_en: titleEn,
      content_ja: contentJa,
      content_en: contentEn,
      published,
    })
    setSaving(false)
  }

  return (
    <SquircleBox cornerRadius={14} className="p-6" style={{ background: 'var(--surface)' }}>
      {/* Date + Published row */}
      <div className="flex items-center gap-4 mb-4">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="text-sm px-3 py-2 rounded-lg border-none outline-none"
          style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
        />
        <label className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <input
            type="checkbox"
            checked={published}
            onChange={(e) => setPublished(e.target.checked)}
            className="accent-teal-500"
          />
          Published
        </label>
      </div>

      {/* Language toggle for textareas */}
      <div className="flex gap-1 mb-3">
        {(['both', 'ja', 'en'] as const).map((l) => (
          <Squircle key={l} asChild cornerRadius={6} cornerSmoothing={0.8}>
            <button
              onClick={() => setLang(l)}
              className="px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: lang === l ? 'var(--selected-bg)' : 'var(--surface-hover)',
                color: lang === l ? 'var(--selected-text)' : 'var(--text-muted)',
              }}
            >
              {l === 'both' ? 'Both' : l === 'ja' ? '日本語' : 'English'}
            </button>
          </Squircle>
        ))}
      </div>

      {/* Titles */}
      <div className={`grid gap-4 mb-3 ${lang === 'both' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {(lang === 'both' || lang === 'ja') && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>タイトル</label>
            <input
              value={titleJa}
              onChange={(e) => setTitleJa(e.target.value)}
              placeholder="日本語のタイトル..."
              className="w-full text-sm px-3 py-2 rounded-lg border-none outline-none"
              style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
            />
          </div>
        )}
        {(lang === 'both' || lang === 'en') && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>Title</label>
            <input
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder="English title..."
              className="w-full text-sm px-3 py-2 rounded-lg border-none outline-none"
              style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
            />
          </div>
        )}
      </div>

      {/* Body (supports markdown) */}
      <div className={`grid gap-4 mb-4 ${lang === 'both' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {(lang === 'both' || lang === 'ja') && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>本文 <span className="font-normal opacity-60">（markdown対応）</span></label>
            <textarea
              value={contentJa}
              onChange={(e) => setContentJa(e.target.value)}
              rows={6}
              placeholder="日本語でニュースを入力..."
              className="w-full text-sm px-3 py-2 rounded-lg border-none outline-none resize-y font-mono"
              style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
            />
          </div>
        )}
        {(lang === 'both' || lang === 'en') && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>Body <span className="font-normal opacity-60">(markdown supported)</span></label>
            <textarea
              value={contentEn}
              onChange={(e) => setContentEn(e.target.value)}
              rows={6}
              placeholder="Enter news body in English..."
              className="w-full text-sm px-3 py-2 rounded-lg border-none outline-none resize-y font-mono"
              style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3">
        <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
          >
            {saving ? '...' : item ? 'Save' : 'Publish'}
          </button>
        </Squircle>
        <button
          onClick={onCancel}
          className="text-sm transition-colors hover:opacity-80"
          style={{ color: 'var(--text-muted)' }}
        >
          Cancel
        </button>
        {item && onDelete && (
          <button
            onClick={onDelete}
            className="text-sm ml-auto transition-colors hover:opacity-80"
            style={{ color: 'var(--danger)' }}
          >
            Delete
          </button>
        )}
      </div>
    </SquircleBox>
  )
}

// ─── Admin Content ───
function AdminContent() {
  const { user, session, loading } = useAuth()
  const { locale } = useLanguage()
  const [activeTab, setActiveTab] = useState<Tab>('overview')

  // Stats
  const [stats, setStats] = useState<Stats | null>(null)
  const [loadingStats, setLoadingStats] = useState(true)

  // News
  const [newsList, setNewsList] = useState<NewsItem[]>([])
  const [loadingNews, setLoadingNews] = useState(true)
  const [editingNews, setEditingNews] = useState<NewsItem | null | 'new'>(null)

  // Upcoming lessons
  const [lessons, setLessons] = useState<AdminLesson[]>([])
  const [loadingLessons, setLoadingLessons] = useState(true)

  // Students
  const [studentList, setStudentList] = useState<StudentProfile[]>([])
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const [studentProgress, setStudentProgress] = useState<StudentProgress | null>(null)
  const [loadingStudents, setLoadingStudents] = useState(false)
  const [loadingProgress, setLoadingProgress] = useState(false)
  const [studentPhraseVisible, setStudentPhraseVisible] = useState(20)
  const [expandedInsightId, setExpandedInsightId] = useState<string | null>(null)
  const [impersonating, setImpersonating] = useState(false)

  // Tutor grading queue
  const [gradingItems, setGradingItems] = useState<GradingItem[]>([])
  const [loadingGrading, setLoadingGrading] = useState(false)
  const [gradingFetched, setGradingFetched] = useState(false)
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; comment: string }>>({})
  const [savingAttempt, setSavingAttempt] = useState<string | null>(null)
  const [gradingMsg, setGradingMsg] = useState('')
  const [expandedAttempts, setExpandedAttempts] = useState<Set<string>>(new Set())

  // Answer editor (edit a specific attempt's responses)
  const [editorAttemptId, setEditorAttemptId] = useState('')
  const [editorData, setEditorData] = useState<EditorData | null>(null)
  const [editorLoading, setEditorLoading] = useState(false)
  const [editorError, setEditorError] = useState('')
  const [editorDirty, setEditorDirty] = useState<Record<string, string[]>>({}) // questionId → selectedOptionIds
  const [editorScoreDirty, setEditorScoreDirty] = useState<Record<string, { score: string; feedback: string }>>({}) // questionId → score+feedback
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorMsg, setEditorMsg] = useState('')

  // Settings
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadingSettings, setLoadingSettings] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsMsg, setSettingsMsg] = useState('')

  // Permissions (per-user feature access)
  const [permUsers, setPermUsers] = useState<PermUser[]>([])
  const [loadingPerms, setLoadingPerms] = useState(false)
  const [permsFetched, setPermsFetched] = useState(false)
  const [permSearch, setPermSearch] = useState('')
  const [selectedPermUserId, setSelectedPermUserId] = useState<string | null>(null)
  const [permDraft, setPermDraft] = useState<FeaturePerms | null>(null)
  const [savingPerms, setSavingPerms] = useState(false)
  const [permsMsg, setPermsMsg] = useState('')

  const isAdmin = user && ADMIN_EMAILS.includes(user.email || '')

  const headers = useCallback(() => ({
    Authorization: `Bearer ${session?.access_token}`,
    'Content-Type': 'application/json',
  }), [session?.access_token])

  // Fetch stats
  const fetchStats = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingStats(true)
    try {
      const res = await fetch('/api/admin/stats', { headers: headers() })
      if (res.ok) setStats(await res.json())
    } catch { /* */ }
    setLoadingStats(false)
  }, [session?.access_token, headers])

  // Fetch news
  const fetchNews = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingNews(true)
    try {
      const res = await fetch('/api/admin/news', { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setNewsList(data.news || [])
      }
    } catch { /* */ }
    setLoadingNews(false)
  }, [session?.access_token, headers])

  // Fetch upcoming lessons
  const fetchLessons = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingLessons(true)
    try {
      const res = await fetch('/api/admin/lessons', { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setLessons(data.lessons || [])
      }
    } catch { /* */ }
    setLoadingLessons(false)
  }, [session?.access_token, headers])

  // Fetch settings
  const fetchSettings = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingSettings(true)
    try {
      const res = await fetch('/api/admin/settings', { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setSettings(data.settings)
      }
    } catch { /* */ }
    setLoadingSettings(false)
  }, [session?.access_token, headers])

  // Fetch per-user permissions (lazy — only when the tab opens)
  const fetchPermissions = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingPerms(true)
    try {
      const res = await fetch('/api/admin/permissions', { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setPermUsers(data.users || [])
      }
    } catch { /* */ }
    setLoadingPerms(false)
    setPermsFetched(true)
  }, [session?.access_token, headers])

  useEffect(() => {
    if (!loading && !user) window.location.href = '/'
    if (!loading && user && !ADMIN_EMAILS.includes(user.email || '')) window.location.href = '/dashboard'
  }, [user, loading])

  // Fetch the tutor grading queue
  const fetchGrading = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingGrading(true)
    try {
      const res = await fetch('/api/admin/tests/grading', { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setGradingItems(data.items || [])
      }
    } catch { /* */ }
    setLoadingGrading(false)
    setGradingFetched(true)
  }, [session?.access_token, headers])

  useEffect(() => {
    if (activeTab === 'grading' && !gradingFetched && !loadingGrading) fetchGrading()
  }, [activeTab, gradingFetched, loadingGrading, fetchGrading])

  // Save tutor grades for one attempt (all of its queued responses must be scored).
  const saveAttemptGrades = useCallback(async (attemptId: string) => {
    const items = gradingItems.filter(it => it.attempt_id === attemptId)
    const grades = items.map(it => ({
      responseId: it.response_id,
      score: Number(gradeInputs[it.response_id]?.score),
      comment: gradeInputs[it.response_id]?.comment || undefined,
    }))
    if (grades.some(g => !Number.isFinite(g.score))) return
    setSavingAttempt(attemptId)
    setGradingMsg('')
    try {
      const res = await fetch('/api/admin/tests/grading', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ grades }),
      })
      if (!res.ok) throw new Error('failed')
      setGradingItems(prev => prev.filter(it => it.attempt_id !== attemptId))
      setGradingMsg('Graded — the student has been notified.')
    } catch {
      setGradingMsg('Saving grades failed — please try again.')
    }
    setSavingAttempt(null)
  }, [gradingItems, gradeInputs, headers])

  // Load an attempt into the answer editor
  const loadAttemptEditor = useCallback(async (id: string) => {
    if (!session?.access_token || !id.trim()) return
    setEditorLoading(true)
    setEditorError('')
    setEditorData(null)
    setEditorDirty({})
    setEditorScoreDirty({})
    setEditorMsg('')
    try {
      const res = await fetch(`/api/admin/tests/attempts/${id.trim()}/edit`, { headers: headers() })
      if (!res.ok) { setEditorError(res.status === 404 ? 'Attempt not found' : 'Failed to load'); return }
      setEditorData(await res.json())
    } catch { setEditorError('Network error') }
    setEditorLoading(false)
  }, [session?.access_token, headers])

  // Save edited answers and regrade
  const saveEditorChanges = useCallback(async () => {
    if (!session?.access_token || !editorData) return
    const updates = Object.entries(editorDirty).map(([questionId, selectedOptionIds]) => ({ questionId, selectedOptionIds }))
    const scoreUpdates = Object.entries(editorScoreDirty)
      .filter(([, v]) => v.score !== '')
      .map(([questionId, v]) => ({ questionId, score: Number(v.score), feedback: v.feedback || undefined }))
    if (updates.length === 0 && scoreUpdates.length === 0) { setEditorMsg('No changes to save'); return }
    setEditorSaving(true)
    setEditorMsg('')
    try {
      const res = await fetch(`/api/admin/tests/attempts/${editorData.attempt.id}/edit`, {
        method: 'POST', headers: headers(),
        body: JSON.stringify({
          ...(updates.length > 0 ? { updates } : {}),
          ...(scoreUpdates.length > 0 ? { scoreUpdates } : {}),
        }),
      })
      if (!res.ok) throw new Error('failed')
      const total = updates.length + scoreUpdates.length
      setEditorMsg(`Saved ${total} change${total === 1 ? '' : 's'} and regraded.`)
      setEditorDirty({})
      setEditorScoreDirty({})
      await loadAttemptEditor(editorData.attempt.id)
    } catch { setEditorMsg('Save failed — please try again.') }
    setEditorSaving(false)
  }, [session?.access_token, editorData, editorDirty, editorScoreDirty, headers, loadAttemptEditor])

  // Re-open an attempt for a speaking-only finish: recovers the score now
  // (clears any stale skill row) and lets the student return to record the
  // audio they skipped. Grading the rest is untouched.
  const [reopeningSpeaking, setReopeningSpeaking] = useState(false)
  const reopenSpeaking = useCallback(async () => {
    if (!session?.access_token || !editorData) return
    if (!confirm('Re-open this attempt so the student can record their speaking section? Their current score is recomputed now, and speaking is graded when they submit.')) return
    setReopeningSpeaking(true)
    setEditorMsg('')
    try {
      const res = await fetch(`/api/admin/tests/attempts/${editorData.attempt.id}/reopen-speaking`, {
        method: 'POST', headers: headers(),
      })
      if (!res.ok) throw new Error('failed')
      setEditorMsg('Re-opened for speaking. The student can now return to their test to record and submit.')
      await loadAttemptEditor(editorData.attempt.id)
    } catch { setEditorMsg('Could not re-open — please try again.') }
    setReopeningSpeaking(false)
  }, [session?.access_token, editorData, headers, loadAttemptEditor])

  // Fetch student list
  const fetchStudents = useCallback(async () => {
    if (!session?.access_token) return
    setLoadingStudents(true)
    try {
      const res = await fetch('/api/admin/students', { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setStudentList(data.students || [])
      }
    } catch { /* */ }
    setLoadingStudents(false)
  }, [session?.access_token, headers])

  // Fetch individual student progress
  const fetchStudentProgress = useCallback(async (studentId: string) => {
    if (!session?.access_token) return
    setLoadingProgress(true)
    setStudentProgress(null)
    setStudentPhraseVisible(20)
    try {
      const res = await fetch(`/api/admin/students/${studentId}`, { headers: headers() })
      if (res.ok) {
        const data = await res.json()
        setStudentProgress(data)
      }
    } catch { /* */ }
    setLoadingProgress(false)
  }, [session?.access_token, headers])

  useEffect(() => {
    if (isAdmin && session?.access_token) {
      fetchStats()
      fetchNews()
      fetchLessons()
      fetchSettings()
    }
  }, [isAdmin, session?.access_token, fetchStats, fetchNews, fetchLessons, fetchSettings])

  // Fetch students when tab is selected
  useEffect(() => {
    if (activeTab === 'students' && studentList.length === 0 && !loadingStudents) {
      fetchStudents()
    }
  }, [activeTab, studentList.length, loadingStudents, fetchStudents])

  // Fetch progress when student is selected
  useEffect(() => {
    if (selectedStudentId) {
      fetchStudentProgress(selectedStudentId)
    }
  }, [selectedStudentId, fetchStudentProgress])

  // Fetch permissions when the tab is first opened
  useEffect(() => {
    if (activeTab === 'permissions' && !permsFetched && !loadingPerms) {
      fetchPermissions()
    }
  }, [activeTab, permsFetched, loadingPerms, fetchPermissions])

  // Impersonate student — open their dashboard in a new tab
  const handleViewAs = useCallback(async (email: string) => {
    if (!session?.access_token) return
    setImpersonating(true)
    try {
      const res = await fetch('/api/admin/impersonate', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ email }),
      })
      if (res.ok) {
        const { url } = await res.json()
        window.open(url, '_blank')
      } else {
        const err = await res.json()
        alert(`Failed to impersonate: ${err.error}`)
      }
    } catch {
      alert('Failed to generate impersonation link')
    }
    setImpersonating(false)
  }, [session?.access_token, headers])

  // News CRUD
  const saveNews = async (data: Partial<NewsItem>) => {
    const method = data.id ? 'PUT' : 'POST'
    // Attach poster info from the logged-in admin's profile
    const posterName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || ''
    const posterAvatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || ''
    const res = await fetch('/api/admin/news', {
      method,
      headers: headers(),
      body: JSON.stringify({ ...data, poster_name: posterName, poster_avatar_url: posterAvatarUrl }),
    })
    if (res.ok) {
      setEditingNews(null)
      fetchNews()
    }
  }

  const deleteNews = async (id: string) => {
    const res = await fetch(`/api/admin/news?id=${id}`, {
      method: 'DELETE',
      headers: headers(),
    })
    if (res.ok) {
      setEditingNews(null)
      fetchNews()
    }
  }

  // Save settings
  const saveSettings = async () => {
    if (!settings) return
    setSavingSettings(true)
    setSettingsMsg('')
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: headers(),
      body: JSON.stringify(settings),
    })
    if (res.ok) {
      setSettingsMsg('Saved ✓')
      setTimeout(() => setSettingsMsg(''), 2000)
    } else {
      setSettingsMsg('Failed to save')
    }
    setSavingSettings(false)
  }

  // Save per-user permissions
  const savePermissions = async () => {
    if (!selectedPermUserId || !permDraft) return
    setSavingPerms(true)
    setPermsMsg('')
    const res = await fetch('/api/admin/permissions', {
      method: 'PUT',
      headers: headers(),
      body: JSON.stringify({ userId: selectedPermUserId, permissions: permDraft }),
    })
    if (res.ok) {
      const data = await res.json()
      setPermsMsg('Saved ✓')
      setTimeout(() => setPermsMsg(''), 2000)
      setPermUsers(prev => prev.map(u => (
        u.id === selectedPermUserId ? { ...u, permissions: data.permissions, customized: true } : u
      )))
    } else {
      setPermsMsg('Failed to save')
    }
    setSavingPerms(false)
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <div style={{ color: 'var(--text-muted)' }}>Loading...</div>
      </main>
    )
  }
  if (!user || !isAdmin) return null

  const tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'students', label: 'Students' },
    { key: 'news', label: 'News' },
    { key: 'grading', label: 'Grading' },
    { key: 'settings', label: 'Settings' },
    { key: 'permissions', label: 'Permissions' },
    { key: 'testing', label: 'Testing' },
  ]

  return (
    <main className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <div className="max-w-4xl mx-auto">
        <Header />

        <section className="py-8 px-6">
          <h1 className="text-3xl font-bold mb-8" style={{ color: 'var(--text)' }}>Admin</h1>

          {/* Tabs */}
          <div className="flex gap-1 mb-8" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
            {tabs.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className="px-5 py-3 font-medium transition-colors relative"
                style={{ color: activeTab === key ? 'var(--text)' : 'var(--text-muted)' }}
              >
                {label}
                {activeTab === key && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5" style={{ background: 'var(--accent)' }} />
                )}
              </button>
            ))}
          </div>

          {/* ═══ OVERVIEW ═══ */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <a href="/admin/vocab-scenes" style={{ display: 'inline-block', padding: '10px 16px', borderRadius: 999, background: '#1a1a1a', color: '#fff', fontWeight: 600, textDecoration: 'none' }}>
                Open Vocab scene editor →
              </a>
              {loadingStats ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
              ) : stats ? (
                <div className="flex flex-wrap gap-4">
                  <StatCard label="Students" value={stats.totalUsers} />
                  <StatCard label="Upcoming" value={stats.upcomingLessons} />
                  <StatCard label="Completed" value={stats.completedLessons} />
                  <StatCard label="No-shows" value={stats.noShowLessons ?? 0} />
                </div>
              ) : (
                <p style={{ color: 'var(--text-muted)' }}>Could not load stats</p>
              )}

              {/* Lesson ratings (classroom, admin-only) */}
              <RatingsCard token={session?.access_token} />

              {/* Upcoming Lessons */}
              <div>
                <h2 className="text-lg font-semibold mb-4" style={{ color: 'var(--text)' }}>Upcoming Lessons</h2>
                {loadingLessons ? (
                  <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
                ) : lessons.length === 0 ? (
                  <SquircleBox cornerRadius={12} className="p-6 text-center" style={{ background: 'var(--surface)' }}>
                    <p style={{ color: 'var(--text-muted)' }}>No upcoming lessons</p>
                  </SquircleBox>
                ) : (
                  <div className="space-y-2">
                    {lessons.map((lesson) => {
                      const dt = new Date(`${lesson.date}T${lesson.start_time}+09:00`)
                      const dateStr = dt.toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric' })
                      const timeStr = dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
                      const profileEmail = lesson.profiles?.email
                      const studentName = lesson.profiles?.display_name
                        || (profileEmail && !profileEmail.endsWith('@line.eigo.io') ? profileEmail : null)
                        || 'Unknown'

                      return (
                        <SquircleBox
                          key={lesson.id}
                          cornerRadius={12}
                          className="flex items-center justify-between px-5 py-4"
                          style={{ background: 'var(--surface)' }}
                        >
                          <div className="flex items-center gap-4">
                            <div>
                              <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>{studentName}</p>
                              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                {dateStr} at {timeStr} JST · {lesson.duration_minutes} min
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {lesson.classroom_enabled ? (
                              <>
                                {/* Pilot: the eigo classroom, with the raw Whereby host link kept as a fallback */}
                                {lesson.whereby_host_url && (
                                  <a
                                    href={lesson.whereby_host_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-medium transition-opacity hover:opacity-70"
                                    style={{ color: 'var(--text-muted)' }}
                                    title="Open the plain Whereby room instead (fallback)"
                                  >
                                    Whereby
                                  </a>
                                )}
                                <Squircle asChild cornerRadius={8} cornerSmoothing={0.8}>
                                  <a
                                    href={`/classroom/${lesson.id}`}
                                    className="px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
                                    style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                                  >
                                    Classroom →
                                  </a>
                                </Squircle>
                              </>
                            ) : (lesson.whereby_host_url || lesson.whereby_room_url) && (
                              <Squircle asChild cornerRadius={8} cornerSmoothing={0.8}>
                                <a
                                  href={lesson.whereby_host_url || lesson.whereby_room_url!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-90"
                                  style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                                >
                                  Enter →
                                </a>
                              </Squircle>
                            )}
                            <span
                              className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                              style={{ background: 'var(--accent)', color: 'var(--selected-text)', opacity: 0.8 }}
                            >
                              confirmed
                            </span>
                          </div>
                        </SquircleBox>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Dashboard link */}
              <a
                href="/dashboard"
                className="inline-block text-sm transition-colors hover:opacity-80"
                style={{ color: 'var(--accent)' }}
              >
                View student dashboard →
              </a>
            </div>
          )}

          {/* ═══ NEWS ═══ */}
          {activeTab === 'news' && (
            <div className="space-y-4">
              {/* New post button */}
              {editingNews !== 'new' && (
                <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                  <button
                    onClick={() => setEditingNews('new')}
                    className="px-5 py-2.5 text-sm font-medium transition-colors hover:opacity-90"
                    style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                  >
                    + New post
                  </button>
                </Squircle>
              )}

              {/* New post editor */}
              {editingNews === 'new' && (
                <NewsEditor
                  item={null}
                  onSave={saveNews}
                  onCancel={() => setEditingNews(null)}
                />
              )}

              {/* News list */}
              {loadingNews ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
              ) : newsList.length === 0 ? (
                <SquircleBox cornerRadius={12} className="p-8 text-center" style={{ background: 'var(--surface)' }}>
                  <p style={{ color: 'var(--text-muted)' }}>No news posts yet</p>
                </SquircleBox>
              ) : (
                newsList.map((item) => (
                  <div key={item.id}>
                    {editingNews && typeof editingNews === 'object' && editingNews.id === item.id ? (
                      <NewsEditor
                        item={item}
                        onSave={saveNews}
                        onDelete={() => deleteNews(item.id)}
                        onCancel={() => setEditingNews(null)}
                      />
                    ) : (
                      <SquircleBox
                        cornerRadius={12}
                        className="flex items-start justify-between px-5 py-4 cursor-pointer transition-opacity hover:opacity-90"
                        style={{ background: 'var(--surface)' }}
                        onClick={() => setEditingNews(item)}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 mb-1">
                            <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>{item.date}</span>
                            {!item.published && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded" style={{ background: 'var(--warning)', color: '#fff' }}>
                                Draft
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>{item.title_en || item.title_ja || item.content_en || item.content_ja}</p>
                          {(item.content_en || item.content_ja) && (item.title_en || item.title_ja) && (
                            <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>{item.content_en || item.content_ja}</p>
                          )}
                        </div>
                        <span className="text-xs ml-3 shrink-0" style={{ color: 'var(--text-subtle)' }}>Edit →</span>
                      </SquircleBox>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* ═══ SETTINGS ═══ */}
          {/* ═══ GRADING (tutor review queue) ═══ */}
          {activeTab === 'grading' && (
            <div className="space-y-4">
              {/* ─── Answer Editor: look up + fix a student's responses ─── */}
              <SquircleBox cornerRadius={14} className="p-5 space-y-4" style={{ background: 'var(--surface)' }}>
                <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>Edit student answers</p>
                <div className="flex gap-2">
                  <input
                    type="text" value={editorAttemptId}
                    onChange={e => setEditorAttemptId(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') loadAttemptEditor(editorAttemptId) }}
                    placeholder="Paste attempt ID…"
                    className="flex-1 px-3 py-2 rounded-lg text-sm outline-none"
                    style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                  />
                  <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                    <button
                      onClick={() => loadAttemptEditor(editorAttemptId)}
                      disabled={editorLoading || !editorAttemptId.trim()}
                      className="px-4 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-40"
                      style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                    >
                      {editorLoading ? 'Loading…' : 'Load'}
                    </button>
                  </Squircle>
                </div>

                {editorError && <p className="text-sm" style={{ color: 'var(--danger)' }}>{editorError}</p>}
                {editorMsg && <p className="text-sm" style={{ color: 'var(--accent)' }}>{editorMsg}</p>}

                {editorData && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{editorData.student.name}</p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {editorData.form.title} · Status: {editorData.attempt.status}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {(Object.keys(editorDirty).length + Object.keys(editorScoreDirty).length) > 0 && (
                          <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                            <button
                              onClick={saveEditorChanges}
                              disabled={editorSaving}
                              className="px-4 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-40"
                              style={{ background: 'var(--success)', color: '#fff' }}
                            >
                              {editorSaving ? 'Saving…' : `Save & regrade (${Object.keys(editorDirty).length + Object.keys(editorScoreDirty).length})`}
                            </button>
                          </Squircle>
                        )}
                        {editorData.attempt.status !== 'in_progress' && (
                          <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                            <button
                              onClick={reopenSpeaking}
                              disabled={reopeningSpeaking || editorData.attempt.status === 'awaiting_speaking'}
                              className="px-4 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-40"
                              style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                            >
                              {reopeningSpeaking
                                ? 'Re-opening…'
                                : editorData.attempt.status === 'awaiting_speaking'
                                  ? 'Awaiting speaking'
                                  : 'Reopen speaking'}
                            </button>
                          </Squircle>
                        )}
                        <button
                          onClick={() => { setEditorData(null); setEditorDirty({}); setEditorScoreDirty({}); setEditorMsg('') }}
                          className="text-sm px-3 py-1.5 rounded-lg transition-colors hover:opacity-80"
                          style={{ color: 'var(--text-muted)', boxShadow: '0 0 0 1px var(--border)' }}
                        >
                          Close
                        </button>
                      </div>
                    </div>

                    {editorData.sections.map(section => (
                      <div key={section.id}>
                        <p className="text-xs font-semibold uppercase tracking-wide mb-2 px-1" style={{ color: 'var(--text-muted)' }}>
                          {section.skill}{section.part_label ? ` · ${section.part_label}` : ''}{section.title ? ` — ${section.title}` : ''}
                        </p>
                        {section.groups.map(group => (
                          <div key={group.id} className="space-y-3 mb-4">
                            {group.passage_text && (
                              <details className="text-xs">
                                <summary className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>Show passage</summary>
                                <p className="mt-1 whitespace-pre-line p-2 rounded text-xs" style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}>{group.passage_text}</p>
                              </details>
                            )}
                            {group.audio_url && (
                              <audio controls src={group.audio_url} className="w-full h-8" preload="none" />
                            )}
                            {group.questions.map(q => {
                              // ── Auto-choice: clickable options ──
                              if (q.scoring_method === 'auto_choice') {
                                const currentSelection = editorDirty[q.id] ?? q.response?.selected_option_ids ?? []
                                const isDirty = q.id in editorDirty
                                const origScore = q.response?.score
                                const origCorrect = q.response?.is_correct
                                return (
                                  <div key={q.id} className="rounded-lg p-3 space-y-2" style={{ background: isDirty ? 'var(--accent-faint, rgba(0,180,160,0.06))' : 'transparent', border: isDirty ? '1px solid var(--accent)' : '1px solid var(--border)' }}>
                                    <div className="flex items-center justify-between">
                                      <p className="text-sm" style={{ color: 'var(--text)' }}>{q.prompt}</p>
                                      <span className="text-xs shrink-0 ml-2" style={{ color: origCorrect ? 'var(--success)' : origScore === 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                                        {origScore !== null && origScore !== undefined ? `${origScore}/${q.max_score}` : 'ungraded'}
                                      </span>
                                    </div>
                                    <div className="space-y-1">
                                      {q.options.map(opt => {
                                        const isSelected = currentSelection.includes(opt.id)
                                        const isCorrect = opt.is_correct
                                        return (
                                          <button
                                            key={opt.id}
                                            onClick={() => {
                                              const newSel = isSelected ? currentSelection.filter(id => id !== opt.id) : [...currentSelection, opt.id]
                                              setEditorDirty(prev => ({ ...prev, [q.id]: newSel }))
                                            }}
                                            className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors"
                                            style={{
                                              background: isSelected ? 'var(--accent)' : 'var(--surface-hover)',
                                              color: isSelected ? 'var(--selected-text)' : 'var(--text-secondary)',
                                              opacity: 1,
                                            }}
                                          >
                                            <span className="font-medium shrink-0 w-5">{opt.label}</span>
                                            <span className="flex-1">{opt.content}</span>
                                            {isCorrect && <span className="text-xs shrink-0" style={{ color: isSelected ? 'var(--selected-text)' : 'var(--success)' }}>✓ correct</span>}
                                          </button>
                                        )
                                      })}
                                    </div>
                                    {isDirty && (
                                      <button
                                        onClick={() => setEditorDirty(prev => { const n = { ...prev }; delete n[q.id]; return n })}
                                        className="text-xs" style={{ color: 'var(--text-muted)' }}
                                      >
                                        ↩ Undo change
                                      </button>
                                    )}
                                  </div>
                                )
                              }

                              // ── Writing / speaking: editable score + feedback ──
                              if (!q.response) return null
                              const scoreDirty = editorScoreDirty[q.id]
                              const isDirtyScore = q.id in editorScoreDirty
                              const currentScore = scoreDirty?.score ?? (q.response.score !== null && q.response.score !== undefined ? String(q.response.score) : '')
                              const existingFeedback = q.response.ai_feedback ?? {}
                              const currentFeedback = scoreDirty?.feedback ?? (existingFeedback.tutor_comment as string || '')
                              const aiStrengths = existingFeedback.strengths_en as string || ''
                              const aiImprovements = existingFeedback.improvements_en as string || ''
                              return (
                                <div key={q.id} className="rounded-lg p-3 space-y-2" style={{ background: isDirtyScore ? 'var(--accent-faint, rgba(0,180,160,0.06))' : 'transparent', border: isDirtyScore ? '1px solid var(--accent)' : '1px solid var(--border)' }}>
                                  <div className="flex items-center justify-between">
                                    <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                                      <span className="uppercase text-[10px] tracking-wide mr-2 px-1.5 py-0.5 rounded" style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)' }}>
                                        {q.scoring_method.replace('_', ' ')}
                                      </span>
                                      {q.prompt}
                                    </p>
                                    <span className="text-xs shrink-0 ml-2" style={{ color: 'var(--text-muted)' }}>
                                      {q.response.score !== null && q.response.score !== undefined ? `${q.response.score}/${q.max_score}` : 'ungraded'}
                                    </span>
                                  </div>

                                  {/* Student's answer */}
                                  <div className="text-sm whitespace-pre-wrap p-3 rounded-lg" style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}>
                                    {q.response.text_response || <em style={{ color: 'var(--text-muted)' }}>(no answer)</em>}
                                  </div>

                                  {/* AI feedback (read-only reference) */}
                                  {(aiStrengths || aiImprovements) && (
                                    <details className="text-xs">
                                      <summary className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>AI feedback</summary>
                                      <div className="mt-1 p-2 rounded space-y-1" style={{ background: 'var(--surface-hover)' }}>
                                        {aiStrengths && <p style={{ color: 'var(--text-secondary)' }}><strong>Strengths:</strong> {aiStrengths}</p>}
                                        {aiImprovements && <p style={{ color: 'var(--text-secondary)' }}><strong>To improve:</strong> {aiImprovements}</p>}
                                      </div>
                                    </details>
                                  )}

                                  {/* Editable score + tutor feedback */}
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>Score</span>
                                    <input
                                      type="number" min={0} max={q.max_score} step={0.5} value={currentScore}
                                      onChange={e => setEditorScoreDirty(prev => ({ ...prev, [q.id]: { score: e.target.value, feedback: currentFeedback } }))}
                                      placeholder={`0–${q.max_score}`}
                                      className="w-20 px-3 py-2 rounded-lg text-sm outline-none"
                                      style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                                    />
                                    <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>/ {q.max_score}</span>
                                  </div>
                                  <div>
                                    <span className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>Tutor feedback (visible to student)</span>
                                    <textarea
                                      value={currentFeedback}
                                      onChange={e => setEditorScoreDirty(prev => ({ ...prev, [q.id]: { score: currentScore, feedback: e.target.value } }))}
                                      placeholder="Explain the score or provide specific feedback…"
                                      rows={3}
                                      className="w-full px-3 py-2 rounded-lg text-sm outline-none resize-y"
                                      style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                                    />
                                  </div>
                                  {isDirtyScore && (
                                    <button
                                      onClick={() => setEditorScoreDirty(prev => { const n = { ...prev }; delete n[q.id]; return n })}
                                      className="text-xs" style={{ color: 'var(--text-muted)' }}
                                    >
                                      ↩ Undo change
                                    </button>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        ))}
                      </div>
                    ))}

                    {/* Floating save bar */}
                    {(Object.keys(editorDirty).length + Object.keys(editorScoreDirty).length) > 0 && (
                      <div className="sticky bottom-4 flex justify-end">
                        <Squircle asChild cornerRadius={12} cornerSmoothing={0.8}>
                          <button
                            onClick={saveEditorChanges}
                            disabled={editorSaving}
                            className="px-5 py-3 text-sm font-semibold shadow-lg transition-colors hover:opacity-90 disabled:opacity-40"
                            style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                          >
                            {editorSaving ? 'Saving…' : `Save & regrade (${Object.keys(editorDirty).length + Object.keys(editorScoreDirty).length} changed)`}
                          </button>
                        </Squircle>
                      </div>
                    )}
                  </div>
                )}
              </SquircleBox>

              {/* ─── Existing tutor grading queue ─── */}
              <div className="flex items-center justify-between">
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  {gradingItems.length > 0
                    ? `${gradingItems.length} answer${gradingItems.length === 1 ? '' : 's'} awaiting review`
                    : 'Tests submitted for teacher review appear here.'}
                </p>
                <button onClick={fetchGrading} disabled={loadingGrading}
                  className="text-sm px-3 py-1.5 rounded-lg transition-colors hover:opacity-80 disabled:opacity-50"
                  style={{ color: 'var(--text-secondary)', boxShadow: '0 0 0 1px var(--border)' }}>
                  {loadingGrading ? 'Loading…' : 'Refresh'}
                </button>
              </div>

              {gradingMsg && <p className="text-sm" style={{ color: 'var(--accent)' }}>{gradingMsg}</p>}

              {loadingGrading && gradingItems.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
              ) : gradingItems.length === 0 ? (
                <SquircleBox cornerRadius={12} className="p-6 text-center" style={{ background: 'var(--surface)' }}>
                  <p style={{ color: 'var(--text-muted)' }}>Nothing to grade 🎉</p>
                </SquircleBox>
              ) : (
                (() => {
                  // Group queue items by attempt: one card per student submission.
                  const byAttempt = new Map<string, GradingItem[]>()
                  for (const it of gradingItems) {
                    const arr = byAttempt.get(it.attempt_id) ?? []
                    arr.push(it)
                    byAttempt.set(it.attempt_id, arr)
                  }
                  return [...byAttempt.entries()].map(([attemptId, items]) => {
                    const first = items[0]
                    const expanded = expandedAttempts.has(attemptId)
                    const scoredCount = items.filter(it => Number.isFinite(Number(gradeInputs[it.response_id]?.score))).length
                    const allScored = scoredCount === items.length
                    return (
                      <SquircleBox key={attemptId} cornerRadius={14} className="overflow-hidden" style={{ background: 'var(--surface)' }}>
                        {/* Collapsible header (lesson-history style) */}
                        <button
                          onClick={() => setExpandedAttempts(prev => {
                            const next = new Set(prev)
                            if (next.has(attemptId)) next.delete(attemptId); else next.add(attemptId)
                            return next
                          })}
                          className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:opacity-80"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold truncate" style={{ color: 'var(--text)' }}>{first.student?.name || 'Student'}</p>
                            <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                              {first.form?.title || 'Practice test'} · {items.length} answer{items.length === 1 ? '' : 's'}
                              {scoredCount > 0 && !allScored ? ` · ${scoredCount}/${items.length} scored` : ''}
                            </p>
                          </div>
                          <span style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', display: 'inline-block', color: 'var(--text-subtle)' }}>▾</span>
                        </button>

                        {expanded && (
                          <div className="px-5 pb-5 space-y-4">
                            {items.map(it => {
                              const inp = gradeInputs[it.response_id] ?? { score: '', comment: '' }
                              const max = it.question?.max_score || it.provisional.max_score || 0
                              const ai = it.provisional.ai_feedback
                              return (
                                <div key={it.response_id} className="pt-3 space-y-2" style={{ borderTop: '1px solid var(--border)' }}>
                                  <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                                    <span className="uppercase text-[10px] tracking-wide mr-2 px-1.5 py-0.5 rounded" style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)' }}>
                                      {it.question?.skill || it.question?.type || '?'}
                                    </span>
                                    {it.question?.prompt}
                                  </p>

                                  {/* What the student saw/heard */}
                                  {it.question?.stimulus_audio_url && (
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>Question audio</span>
                                      <audio controls src={it.question.stimulus_audio_url} className="w-full h-8" preload="none" />
                                    </div>
                                  )}
                                  {it.question?.passage_text && (
                                    <details className="text-xs">
                                      <summary className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>Show passage</summary>
                                      <p className="mt-1 whitespace-pre-line p-2 rounded" style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}>{it.question.passage_text}</p>
                                    </details>
                                  )}
                                  {(it.question?.reference || it.question?.stimulus_transcript) && (
                                    <details className="text-xs">
                                      <summary className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>Grading key / transcript</summary>
                                      {it.question?.reference && (
                                        <p className="mt-1 whitespace-pre-line p-2 rounded" style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}>{it.question.reference}</p>
                                      )}
                                      {it.question?.stimulus_transcript && (
                                        <p className="mt-1 whitespace-pre-line p-2 rounded" style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}>{it.question.stimulus_transcript}</p>
                                      )}
                                    </details>
                                  )}

                                  {/* The student's answer */}
                                  {it.submission.audio_url ? (
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs shrink-0 font-medium" style={{ color: 'var(--text-secondary)' }}>Student answer</span>
                                      <audio controls src={it.submission.audio_url} className="w-full h-8" preload="none" />
                                    </div>
                                  ) : (
                                    <p className="text-sm whitespace-pre-wrap p-3 rounded-lg" style={{ background: 'var(--surface-hover)', color: 'var(--text-secondary)' }}>
                                      {it.submission.text_response || <em>(no answer)</em>}
                                    </p>
                                  )}

                                  {!!(it.provisional.score != null || (ai && (ai.heard || ai.pronunciation))) && (
                                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                      {it.provisional.score != null && <>AI provisional: <strong>{it.provisional.score}/{max}</strong>. </>}
                                      {typeof ai?.heard === 'string' && ai.heard ? <>Heard: “{String(ai.heard)}”</> : null}
                                    </p>
                                  )}

                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number" min={0} max={max} step={0.5} value={inp.score}
                                      onChange={e => setGradeInputs(prev => ({ ...prev, [it.response_id]: { ...inp, score: e.target.value } }))}
                                      placeholder={`0–${max}`}
                                      className="w-24 px-3 py-2 rounded-lg text-sm outline-none"
                                      style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                                    />
                                    <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>/ {max}</span>
                                    <input
                                      type="text" value={inp.comment}
                                      onChange={e => setGradeInputs(prev => ({ ...prev, [it.response_id]: { ...inp, comment: e.target.value } }))}
                                      placeholder="Comment for the student (optional)"
                                      className="flex-1 px-3 py-2 rounded-lg text-sm outline-none"
                                      style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                                    />
                                  </div>
                                </div>
                              )
                            })}

                            <div className="flex justify-end pt-2" style={{ borderTop: '1px solid var(--border)' }}>
                              <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                                <button
                                  onClick={() => saveAttemptGrades(attemptId)}
                                  disabled={!allScored || savingAttempt === attemptId}
                                  className="px-4 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-40"
                                  style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                                >
                                  {savingAttempt === attemptId
                                    ? 'Saving…'
                                    : allScored
                                      ? `Save grades (${items.length})`
                                      : `Score all answers to save (${scoredCount}/${items.length})`}
                                </button>
                              </Squircle>
                            </div>
                          </div>
                        )}
                      </SquircleBox>
                    )
                  })
                })()
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div>
              {loadingSettings ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading...</p>
              ) : settings ? (
                <SquircleBox cornerRadius={14} className="p-6 space-y-6" style={{ background: 'var(--surface)' }}>
                  {/* Time Windows */}
                  <div>
                    <label className="block text-sm font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Teaching windows (JST)
                    </label>
                    <p className="text-xs mb-3" style={{ color: 'var(--text-subtle)' }}>
                      Set the hours when lessons can be booked. Close &lt; Open means it wraps past midnight.
                    </p>

                    <div className="space-y-3">
                      {(settings.time_windows || []).map((w, idx) => (
                        <div key={idx} className="flex items-center gap-3">
                          <div className="flex items-center gap-2">
                            <select
                              value={w.open}
                              onChange={(e) => {
                                const updated = [...settings.time_windows]
                                updated[idx] = { ...updated[idx], open: parseInt(e.target.value) }
                                setSettings({ ...settings, time_windows: updated })
                              }}
                              className="text-sm px-3 py-2 rounded-lg border-none outline-none"
                              style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                            >
                              {Array.from({ length: 24 }, (_, i) => (
                                <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>
                              ))}
                            </select>
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>to</span>
                            <select
                              value={w.close}
                              onChange={(e) => {
                                const updated = [...settings.time_windows]
                                updated[idx] = { ...updated[idx], close: parseInt(e.target.value) }
                                setSettings({ ...settings, time_windows: updated })
                              }}
                              className="text-sm px-3 py-2 rounded-lg border-none outline-none"
                              style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                            >
                              {Array.from({ length: 24 }, (_, i) => (
                                <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>
                              ))}
                            </select>
                          </div>

                          {w.close < w.open && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--accent)', color: 'var(--selected-text)', opacity: 0.8 }}>
                              overnight
                            </span>
                          )}

                          {settings.time_windows.length > 1 && (
                            <button
                              onClick={() => {
                                const updated = settings.time_windows.filter((_, i) => i !== idx)
                                setSettings({ ...settings, time_windows: updated })
                              }}
                              className="text-xs px-2 py-1 rounded-md transition-colors hover:opacity-80"
                              style={{ color: 'var(--danger)' }}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Add window */}
                    <button
                      onClick={() => {
                        const updated = [...(settings.time_windows || []), { open: 9, close: 17 }]
                        setSettings({ ...settings, time_windows: updated })
                      }}
                      className="mt-3 text-xs font-medium transition-colors hover:opacity-80"
                      style={{ color: 'var(--accent)' }}
                    >
                      + Add window
                    </button>
                  </div>

                  {/* Booking buffer */}
                  <div>
                    <label className="block text-sm font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
                      Booking buffer (hours)
                    </label>
                    <p className="text-xs mb-2" style={{ color: 'var(--text-subtle)' }}>
                      Students cannot book a lesson within this many hours
                    </p>
                    <select
                      value={settings.booking_buffer_hours}
                      onChange={(e) => setSettings({ ...settings, booking_buffer_hours: parseInt(e.target.value) })}
                      className="text-sm px-3 py-2 rounded-lg border-none outline-none"
                      style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                    >
                      {[0, 1, 2, 3, 4, 6, 8, 12, 24].map((h) => (
                        <option key={h} value={h}>{h} hour{h !== 1 ? 's' : ''}</option>
                      ))}
                    </select>
                  </div>

                  {/* Save */}
                  <div className="flex items-center gap-3">
                    <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                      <button
                        onClick={saveSettings}
                        disabled={savingSettings}
                        className="px-5 py-2.5 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-50"
                        style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                      >
                        {savingSettings ? '...' : 'Save'}
                      </button>
                    </Squircle>
                    {settingsMsg && (
                      <span className="text-sm" style={{ color: settingsMsg.includes('✓') ? 'var(--success)' : 'var(--danger)' }}>
                        {settingsMsg}
                      </span>
                    )}
                  </div>
                </SquircleBox>
              ) : (
                <p style={{ color: 'var(--text-muted)' }}>Could not load settings</p>
              )}
            </div>
          )}

          {/* ═══ PERMISSIONS TAB ═══ */}
          {activeTab === 'permissions' && (
            <div className="space-y-6">
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Turn features on or off per user. Switching one off overrides their subscription. Use it with a custom plan to tailor what a student gets. A user you’ve never edited has everything on.
              </p>
              {loadingPerms ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading users...</p>
              ) : (
                <>
                  <input
                    type="text"
                    value={permSearch}
                    onChange={(e) => setPermSearch(e.target.value)}
                    placeholder="Search by name or email"
                    className="w-full text-sm px-4 py-2.5 rounded-lg border-none outline-none"
                    style={{ background: 'var(--surface-hover)', color: 'var(--text)' }}
                  />
                  <div className="flex flex-wrap gap-2">
                    {permUsers
                      .filter((u) => {
                        const q = permSearch.trim().toLowerCase()
                        if (!q) return true
                        return (u.email?.toLowerCase().includes(q) ?? false) || (u.display_name?.toLowerCase().includes(q) ?? false)
                      })
                      .slice(0, 60)
                      .map((u) => (
                        <Squircle key={u.id} asChild cornerRadius={10} cornerSmoothing={0.8}>
                          <button
                            onClick={() => {
                              setSelectedPermUserId(u.id)
                              setPermDraft({ ...u.permissions })
                              setPermsMsg('')
                            }}
                            className="px-4 py-2.5 text-sm font-medium transition-all hover:opacity-90 flex items-center gap-2"
                            style={{
                              background: selectedPermUserId === u.id ? 'var(--accent)' : 'var(--surface)',
                              color: selectedPermUserId === u.id ? 'var(--selected-text)' : 'var(--text)',
                            }}
                          >
                            <span>{u.display_name || u.email || u.id.slice(0, 8)}</span>
                            {u.customized && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)' }}>custom</span>
                            )}
                          </button>
                        </Squircle>
                      ))}
                  </div>

                  {selectedPermUserId && permDraft && (() => {
                    const selUser = permUsers.find((u) => u.id === selectedPermUserId)
                    const toggles: { key: keyof FeaturePerms; label: string; desc: string }[] = [
                      { key: 'bookings_enabled', label: 'Bookings', desc: 'Can book and reschedule lessons. Off stops new bookings without closing the account' },
                      { key: 'courses_enabled', label: 'Courses', desc: 'Pronunciation 101 and the course library' },
                      { key: 'tests_enabled', label: 'Tests & exams', desc: 'TOEIC / IELTS / Eiken / Versant / CEFR practice' },
                      { key: 'recordings_enabled', label: 'Lesson recordings', desc: 'New lessons are cloud-recorded and replayable' },
                      { key: 'transcription_enabled', label: 'Transcripts', desc: 'Written transcript of each lesson' },
                      { key: 'classroom_enabled', label: 'New classroom (pilot)', desc: 'Lessons open in the eigo classroom instead of the plain Whereby link' },
                      { key: 'booking_test_mode', label: 'Test bookings', desc: 'Testing only: book any duration at any time, with no subscription or minutes' },
                    ]
                    return (
                      <>
                      <SquircleBox cornerRadius={14} className="p-6 space-y-5" style={{ background: 'var(--surface)' }}>
                        <div>
                          <p className="font-semibold" style={{ color: 'var(--text)' }}>{selUser?.display_name || selUser?.email || 'User'}</p>
                          {selUser?.email && selUser?.display_name && (
                            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{selUser.email}</p>
                          )}
                        </div>
                        <div className="space-y-3">
                          {toggles.map(({ key, label, desc }) => (
                            <div key={key} className="flex items-center justify-between gap-4">
                              <div>
                                <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>{label}</p>
                                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{desc}</p>
                              </div>
                              <button
                                onClick={() => setPermDraft({ ...permDraft, [key]: !permDraft[key] })}
                                role="switch"
                                aria-checked={permDraft[key]}
                                aria-label={label}
                                className="relative shrink-0 w-11 h-6 rounded-full transition-colors"
                                style={{ background: permDraft[key] ? 'var(--accent)' : 'var(--surface-hover)' }}
                              >
                                <span
                                  className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform"
                                  style={{ left: 2, transform: permDraft[key] ? 'translateX(20px)' : 'translateX(0)' }}
                                />
                              </button>
                            </div>
                          ))}
                        </div>
                        {!permDraft.recordings_enabled && (
                          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Recording is decided when a lesson is booked, so this applies to future bookings (past recordings stay hidden too).
                          </p>
                        )}
                        <div className="flex items-center gap-3">
                          <Squircle asChild cornerRadius={10} cornerSmoothing={0.8}>
                            <button
                              onClick={savePermissions}
                              disabled={savingPerms}
                              className="px-5 py-2.5 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-50"
                              style={{ background: 'var(--accent)', color: 'var(--selected-text)' }}
                            >
                              {savingPerms ? '...' : 'Save'}
                            </button>
                          </Squircle>
                          {permsMsg && (
                            <span className="text-sm" style={{ color: permsMsg.includes('✓') ? 'var(--success)' : 'var(--danger)' }}>
                              {permsMsg}
                            </span>
                          )}
                        </div>
                      </SquircleBox>
                      <CourseAccessPanel key={selectedPermUserId} userId={selectedPermUserId} headers={headers} />
                      <CustomPlanPanel
                        userId={selectedPermUserId}
                        userName={selUser?.display_name || selUser?.email || 'This student'}
                        userEmail={selUser?.email ?? null}
                        accessToken={session?.access_token}
                      />
                      </>
                    )
                  })()}
                </>
              )}
            </div>
          )}

          {/* ═══ STUDENTS TAB ═══ */}
          {activeTab === 'students' && (
            <div className="space-y-6">
              {/* Student selector */}
              {loadingStudents ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading students...</p>
              ) : studentList.length === 0 ? (
                <SquircleBox cornerRadius={12} className="p-6 text-center" style={{ background: 'var(--surface)' }}>
                  <p style={{ color: 'var(--text-muted)' }}>No students with bookings yet</p>
                </SquircleBox>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {studentList.map(s => (
                      <Squircle key={s.id} asChild cornerRadius={10} cornerSmoothing={0.8}>
                        <button
                          onClick={() => setSelectedStudentId(s.id === selectedStudentId ? null : s.id)}
                          className="px-4 py-2.5 text-sm font-medium transition-all hover:opacity-90 flex items-center gap-2"
                          style={{
                            background: selectedStudentId === s.id ? 'var(--accent)' : 'var(--surface)',
                            color: selectedStudentId === s.id ? 'var(--selected-text)' : 'var(--text)',
                          }}
                        >
                          {s.avatar_url && (
                            <img src={s.avatar_url} alt="" className="w-5 h-5 rounded-full" />
                          )}
                          {s.display_name || s.email || 'Unknown'}
                          {s.minutesRemaining !== null && (
                            <span
                              className="text-[10px] font-medium px-1.5 py-0.5 rounded-full ml-1"
                              style={{
                                background: selectedStudentId === s.id
                                  ? 'rgba(255, 255, 255, 0.25)'
                                  : s.minutesRemaining < 30 ? 'rgba(240, 96, 96, 0.15)' : 'color-mix(in srgb, var(--accent) 15%, transparent)',
                                color: selectedStudentId === s.id
                                  ? 'var(--selected-text)'
                                  : s.minutesRemaining < 30 ? 'var(--danger)' : 'var(--accent)',
                              }}
                            >
                              {s.minutesRemaining}min
                            </span>
                          )}
                        </button>
                      </Squircle>
                    ))}
                  </div>

                  {/* Student progress content */}
                  {selectedStudentId && (
                    loadingProgress ? (
                      <p style={{ color: 'var(--text-muted)' }}>Loading progress...</p>
                    ) : studentProgress ? (
                      <div className="space-y-6">
                        {/* View as student button */}
                        {studentProgress.profile.email && (
                          <div className="flex justify-end">
                            <Squircle asChild cornerRadius={8} cornerSmoothing={0.8}>
                              <button
                                onClick={() => handleViewAs(studentProgress.profile.email!)}
                                disabled={impersonating}
                                className="px-3 py-1.5 text-xs font-medium transition-all hover:opacity-90"
                                style={{ background: 'var(--surface)', color: 'var(--text-muted)' }}
                              >
                                {impersonating ? 'Opening...' : `View as ${studentProgress.profile.display_name || 'student'}`}
                              </button>
                            </Squircle>
                          </div>
                        )}

                        {/* Overview stats */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Phrases</p>
                            <p className="text-2xl font-bold" style={{ color: 'var(--text)' }}>{studentProgress.stats.totalPhrases}</p>
                          </SquircleBox>
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Reviews</p>
                            <p className="text-2xl font-bold" style={{ color: 'var(--text)' }}>{studentProgress.stats.totalReviews}</p>
                          </SquircleBox>
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Lessons</p>
                            <p className="text-2xl font-bold" style={{ color: 'var(--text)' }}>{studentProgress.stats.totalLessons}</p>
                            {!!studentProgress.stats.noShows && (
                              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{studentProgress.stats.noShows} missed</p>
                            )}
                          </SquircleBox>
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Due now</p>
                            <p className="text-2xl font-bold" style={{ color: studentProgress.stats.dueNow > 0 ? 'var(--accent)' : 'var(--text)' }}>{studentProgress.stats.dueNow}</p>
                          </SquircleBox>
                        </div>

                        {/* Comfort breakdown bar */}
                        {studentProgress.stats.totalPhrases > 0 && (
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: 'var(--text-subtle)' }}>Comfort breakdown</p>
                            <div className="flex rounded-full overflow-hidden h-3 mb-2" style={{ background: 'var(--surface-hover)' }}>
                              {studentProgress.stats.learning > 0 && (
                                <div className="grow-in" style={{ width: `${(studentProgress.stats.learning / studentProgress.stats.totalPhrases) * 100}%`, background: 'var(--blue)' }} />
                              )}
                              {studentProgress.stats.reviewing > 0 && (
                                <div className="grow-in" style={{ width: `${(studentProgress.stats.reviewing / studentProgress.stats.totalPhrases) * 100}%`, background: 'var(--amber)' }} />
                              )}
                              {studentProgress.stats.mastered > 0 && (
                                <div className="grow-in" style={{ width: `${(studentProgress.stats.mastered / studentProgress.stats.totalPhrases) * 100}%`, background: 'var(--accent)' }} />
                              )}
                            </div>
                            <div className="flex gap-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--blue)' }} />
                                Learning ({studentProgress.stats.learning})
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--amber)' }} />
                                Reviewing ({studentProgress.stats.reviewing})
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--accent)' }} />
                                Mastered ({studentProgress.stats.mastered})
                              </span>
                            </div>
                          </SquircleBox>
                        )}

                        {/* Past lessons, each can be marked missed */}
                        <StudentLessons
                          bookings={studentProgress.bookings}
                          token={session?.access_token}
                          onChange={(id, status) => setStudentProgress((p) => {
                            if (!p) return p
                            const bookings = p.bookings.map((b) => (b.id === id ? { ...b, status } : b))
                            return { ...p, bookings, stats: { ...p.stats, noShows: bookings.filter((b) => b.status === 'no_show').length } }
                          })}
                        />

                        {/* Recent activity */}
                        {studentProgress.recentActivity.length > 0 && (
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: 'var(--text-subtle)' }}>Recent activity</p>
                            <div className="space-y-2">
                              {studentProgress.recentActivity.map(card => (
                                <div key={card.id} className="flex items-center justify-between py-1.5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                                      {card.phrase?.phrase_en}
                                    </p>
                                    <p className="text-xs" style={{ color: 'var(--text-subtle)' }}>
                                      {card.phrase?.translation_ja}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0 ml-3">
                                    <span
                                      className="text-xs px-2 py-0.5 rounded-full"
                                      style={{
                                        background: card.comfort_level === 'mastered' ? 'var(--accent-bg)'
                                          : card.comfort_level === 'reviewing' ? 'var(--amber-bg)'
                                          : 'var(--blue-bg)',
                                        color: card.comfort_level === 'mastered' ? 'var(--accent)'
                                          : card.comfort_level === 'reviewing' ? 'var(--amber)'
                                          : 'var(--blue)',
                                      }}
                                    >
                                      {card.comfort_level}
                                    </span>
                                    <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>
                                      {card.last_reviewed
                                        ? new Date(card.last_reviewed).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })
                                        : '—'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </SquircleBox>
                        )}

                        {/* Phrase bank */}
                        {studentProgress.cards.length > 0 && (
                          <SquircleBox cornerRadius={12} className="p-4" style={{ background: 'var(--surface)' }}>
                            <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: 'var(--text-subtle)' }}>
                              Phrase bank ({studentProgress.cards.length})
                            </p>
                            <div className="space-y-1">
                              {studentProgress.cards.slice(0, studentPhraseVisible).map(card => (
                                <div key={card.id} className="flex items-center justify-between py-2 px-2 rounded-lg hover:opacity-80" style={{ background: 'transparent' }}>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm truncate" style={{ color: 'var(--text)' }}>{card.phrase?.phrase_en}</p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0 ml-3">
                                    <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>
                                      {card.review_count}x
                                    </span>
                                    <span className="text-xs px-1.5 py-0.5 rounded-full" style={{ background: 'var(--surface-hover)', color: 'var(--text-subtle)' }}>
                                      {card.phrase?.category}
                                    </span>
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{
                                        background: card.comfort_level === 'mastered' ? 'var(--accent)'
                                          : card.comfort_level === 'reviewing' ? 'var(--amber)'
                                          : 'var(--blue)',
                                      }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                            {studentProgress.cards.length > studentPhraseVisible && (
                              <button
                                onClick={() => setStudentPhraseVisible(prev => prev + 20)}
                                className="w-full mt-3 py-2 text-sm font-medium transition-colors hover:opacity-80"
                                style={{ color: 'var(--accent)' }}
                              >
                                Show more ({studentProgress.cards.length - studentPhraseVisible} remaining)
                              </button>
                            )}
                          </SquircleBox>
                        )}

                        {/* Lesson ratings (classroom) */}
                        <RatingsCard token={session?.access_token} userId={selectedStudentId ?? undefined} />

                        {/* Lesson insights */}
                        {studentProgress.summaries.length > 0 && (
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: 'var(--text-subtle)' }}>
                              Lesson insights ({studentProgress.summaries.length})
                            </p>
                            <div className="space-y-2">
                              {studentProgress.summaries.map(summary => {
                                const isExpanded = expandedInsightId === summary.id
                                const dateObj = summary.booking ? new Date(`${summary.booking.date}T${summary.booking.start_time}`) : null
                                const dateStr = dateObj ? dateObj.toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric' }) : null
                                return (
                                  <SquircleBox key={summary.id} cornerRadius={12} className="overflow-hidden" style={{ background: 'var(--surface)' }}>
                                    {/* Clickable header row */}
                                    <div
                                      className="flex items-center justify-between px-4 py-3 cursor-pointer hover:opacity-80 transition-opacity"
                                      onClick={() => setExpandedInsightId(isExpanded ? null : summary.id)}
                                    >
                                      <div>
                                        {dateStr && (
                                          <p className="font-medium text-sm" style={{ color: 'var(--text)' }}>
                                            {dateStr}
                                            {summary.booking && <span className="text-xs ml-1.5" style={{ color: 'var(--text-secondary)' }}>· {summary.booking.duration_minutes} min</span>}
                                          </p>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2">
                                        {summary.key_topics.slice(0, 2).map((topic, i) => (
                                          <span key={i} className="text-xs px-2 py-0.5 rounded-full" style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)' }}>
                                            {topic}
                                          </span>
                                        ))}
                                        <span style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', display: 'inline-block', color: 'var(--text-subtle)' }}>▾</span>
                                      </div>
                                    </div>

                                    {/* Expandable content */}
                                    <AnimatePresence>
                                      {isExpanded && (
                                        <motion.div
                                          initial={{ height: 0, opacity: 0 }}
                                          animate={{ height: 'auto', opacity: 1 }}
                                          exit={{ height: 0, opacity: 0 }}
                                          transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                                          className="overflow-hidden"
                                        >
                                          <div className="px-4 pb-4 pt-1" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                                            {/* All key topics */}
                                            {summary.key_topics.length > 0 && (
                                              <div className="flex flex-wrap gap-1.5 mb-3">
                                                {summary.key_topics.map((topic, i) => (
                                                  <span key={i} className="text-xs px-2 py-0.5 rounded-full" style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)' }}>
                                                    {topic}
                                                  </span>
                                                ))}
                                              </div>
                                            )}

                                            {/* Summary text */}
                                            <p className="text-sm leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
                                              {locale === 'ja' ? summary.summary_ja : summary.summary_en}
                                            </p>

                                            {/* Mistake patterns */}
                                            {summary.mistake_patterns.length > 0 && (
                                              <div>
                                                <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-subtle)' }}>
                                                  Areas to improve
                                                </p>
                                                <div className="space-y-2">
                                                  {summary.mistake_patterns.map((m, i) => (
                                                    <div key={i} className="text-sm rounded-lg p-3" style={{ background: 'var(--surface-hover)' }}>
                                                      <div className="flex items-start gap-2 mb-1">
                                                        <span className="shrink-0 flex items-center justify-center" style={{ width: '22px', height: '22px', fontSize: '14px', lineHeight: '22px' }}>❌</span>
                                                        <span className="pt-0.5" style={{ color: 'var(--text-muted)', textDecoration: 'line-through' }}>{m.example_student}</span>
                                                      </div>
                                                      <div className="flex items-start gap-2 mb-1.5">
                                                        <span className="shrink-0 flex items-center justify-center" style={{ width: '22px', height: '22px', fontSize: '14px', lineHeight: '22px' }}>✅</span>
                                                        <span className="pt-0.5" style={{ color: 'var(--text)' }}>{m.correction}</span>
                                                      </div>
                                                      <p className="text-xs" style={{ color: 'var(--text)', paddingLeft: '30px' }}>
                                                        {locale === 'ja' ? m.explanation_ja : m.explanation_en}
                                                      </p>
                                                    </div>
                                                  ))}
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </SquircleBox>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {/* Empty state */}
                        {studentProgress.stats.totalPhrases === 0 && studentProgress.summaries.length === 0 && (
                          <SquircleBox cornerRadius={12} className="p-6 text-center" style={{ background: 'var(--surface)' }}>
                            <p style={{ color: 'var(--text-muted)' }}>No study data yet for this student</p>
                          </SquircleBox>
                        )}
                      </div>
                    ) : null
                  )}
                </>
              )}
            </div>
          )}

          {/* ═══ TESTING TAB ═══ */}
          {activeTab === 'testing' && (
            <TestingPanel session={session} />
          )}
        </section>
      </div>
    </main>
  )
}

// ─── Testing Panel ───
// Self-service sandbox for the admin account: simulate a free user (so
// gating, attempt counting and upsell flows behave as they do for real
// users), preview the one-time modals with sample data, and wipe this
// account's progress so flows can be rerun from zero.
function TestingPanel({ session }: { session: { access_token: string } | null }) {
  const [simulate, setSimulate] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const headers = useMemo(() => ({
    'Content-Type': 'application/json',
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  }), [session?.access_token])

  useEffect(() => {
    if (!session?.access_token) return
    fetch('/api/admin/testing', { headers })
      .then(r => r.json())
      .then(d => setSimulate(!!d.simulate_free))
      .catch(() => setSimulate(false))
  }, [session?.access_token, headers])

  const post = async (body: Record<string, unknown>, label: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return null
    setBusy(label); setMsg(null)
    try {
      const r = await fetch('/api/admin/testing', { method: 'POST', headers, body: JSON.stringify(body) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error)
      return d
    } catch (e) {
      setMsg(`${label}: ${e instanceof Error ? e.message : 'failed'}`)
      return null
    } finally { setBusy(null) }
  }

  const previews = [
    { label: 'Upsell modal (book a lesson)', href: '/dashboard/courses/pronunciation?preview=upsell' },
    { label: 'Upsell modal (see plans)', href: '/dashboard/courses/pronunciation?preview=upsell-booked' },
    { label: 'Course announcement', href: '/dashboard?preview=announce' },
  ]
  const clears = [
    { action: 'clear_lesson_progress', label: 'Clear lesson progress', desc: 'Deletes all your course progress and best scores (resets pronunciation attempts to 0/3).' },
    { action: 'clear_test_attempts', label: 'Clear test attempts', desc: 'Deletes all your mock-test attempts, responses and scores.' },
    { action: 'reset_nudges', label: 'Re-arm one-time modals', desc: 'Clears the upsell-dismissed and announcement-seen flags so they can fire again.' },
  ]

  return (
    <div className="space-y-5">
      {/* simulate free user */}
      <SquircleBox cornerRadius={14} className="p-6" style={{ background: 'var(--surface)' }}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>Simulate free user</h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-subtle)' }}>
              Entitlement checks treat this account as non-subscribed: course gating counts your attempts,
              tests paywall, and upsells fire for real. Draft (unpublished) content stays visible.
            </p>
          </div>
          <button
            onClick={async () => {
              const next = !simulate
              const d = await post({ simulate_free: next }, 'Simulate')
              if (d) { setSimulate(next); setMsg(`Simulate free user: ${next ? 'ON' : 'OFF'}`) }
            }}
            disabled={simulate === null || busy !== null}
            aria-pressed={!!simulate}
            className="shrink-0 w-12 h-7 rounded-full relative transition-colors duration-150 disabled:opacity-40"
            style={{ background: simulate ? 'var(--accent)' : 'var(--surface-hover)', border: '1px solid var(--border)' }}>
            <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all duration-150"
              style={{ left: simulate ? 24 : 3, boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
          </button>
        </div>
      </SquircleBox>

      {/* modal previews */}
      <SquircleBox cornerRadius={14} className="p-6" style={{ background: 'var(--surface)' }}>
        <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>Modal previews</h3>
        <p className="text-xs mb-4" style={{ color: 'var(--text-subtle)' }}>
          Force-show with sample data; nothing is stamped, so they stay repeatable.
        </p>
        <div className="flex flex-wrap gap-2">
          {previews.map(p => (
            <a key={p.href} href={p.href} target="_blank" rel="noreferrer"
              className="text-sm px-4 py-2 rounded-full transition-colors"
              style={{ background: 'var(--surface-hover)', color: 'var(--text)', border: '1px solid var(--border)' }}>
              {p.label} ↗
            </a>
          ))}
        </div>
      </SquircleBox>

      {/* data clearing */}
      <SquircleBox cornerRadius={14} className="p-6" style={{ background: 'var(--surface)' }}>
        <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>Reset my data</h3>
        <p className="text-xs mb-4" style={{ color: 'var(--text-subtle)' }}>
          Acts on YOUR account only. Lets you replay gating and upsell flows from a clean slate.
        </p>
        <div className="space-y-3">
          {clears.map(c => (
            <div key={c.action} className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>{c.label}</p>
                <p className="text-xs" style={{ color: 'var(--text-subtle)' }}>{c.desc}</p>
              </div>
              <button
                onClick={async () => {
                  const d = await post({ action: c.action }, c.label, `${c.label} for your account?`)
                  if (d) setMsg(`${c.label}: done${typeof d.cleared === 'number' ? ` (${d.cleared} rows)` : ''}`)
                }}
                disabled={busy !== null}
                className="shrink-0 text-sm px-4 py-2 rounded-full transition-colors disabled:opacity-40"
                style={{ background: 'transparent', color: 'var(--danger, #e5484d)', border: '1px solid var(--danger, #e5484d)' }}>
                {busy === c.label ? '…' : c.label}
              </button>
            </div>
          ))}
        </div>
        {msg && <p className="text-xs mt-4" style={{ color: 'var(--text-muted)' }}>{msg}</p>}
      </SquircleBox>
    </div>
  )
}

export default function Admin() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <div style={{ color: 'var(--text-muted)' }}>Loading...</div>
      </main>
    }>
      <AdminContent />
    </Suspense>
  )
}

/** Self-study courses this student can see in their Courses tab. Each switch saves straight away. */
function CourseAccessPanel({ userId, headers }: { userId: string; headers: () => Record<string, string> }) {
  const [courses, setCourses] = useState<{ slug: string; title: string; assigned: boolean }[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    fetch(`/api/admin/course-assignments?userId=${encodeURIComponent(userId)}`, { headers: headers() })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setCourses(d.courses) })
      .catch(() => setMsg('Could not load courses'))
  }, [userId, headers])

  const toggle = async (slug: string, assigned: boolean) => {
    setBusy(slug)
    setMsg('')
    const res = await fetch('/api/admin/course-assignments', {
      method: 'PUT', headers: headers(), body: JSON.stringify({ userId, slug, assigned }),
    }).catch(() => null)
    if (res?.ok) {
      setCourses(cs => cs && cs.map(c => (c.slug === slug ? { ...c, assigned } : c)))
      setMsg('Saved ✓')
      setTimeout(() => setMsg(''), 2000)
    } else setMsg('Failed to save')
    setBusy(null)
  }

  return (
    <SquircleBox cornerRadius={14} className="p-6 space-y-4" style={{ background: 'var(--surface)' }}>
      <div>
        <p className="font-semibold" style={{ color: 'var(--text)' }}>Self-study courses</p>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          An assigned course appears in this student&rsquo;s Courses tab, and only they can open it. Switching it off keeps their progress and saved words. Changes save straight away.
        </p>
      </div>
      {!courses ? (
        <p className="text-sm" style={{ color: msg ? 'var(--danger)' : 'var(--text-muted)' }}>{msg || 'Loading...'}</p>
      ) : (
        <div className="space-y-3">
          {courses.map(c => (
            <div key={c.slug} className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>{c.title}</p>
              <button
                onClick={() => toggle(c.slug, !c.assigned)}
                disabled={busy === c.slug}
                role="switch"
                aria-checked={c.assigned}
                aria-label={c.title}
                className="relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-50"
                style={{ background: c.assigned ? 'var(--accent)' : 'var(--surface-hover)' }}
              >
                <span
                  className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform"
                  style={{ left: 2, transform: c.assigned ? 'translateX(20px)' : 'translateX(0)' }}
                />
              </button>
            </div>
          ))}
        </div>
      )}
      {courses && msg && <p className="text-sm" style={{ color: msg.includes('✓') ? 'var(--success)' : 'var(--danger)' }}>{msg}</p>}
    </SquircleBox>
  )
}
