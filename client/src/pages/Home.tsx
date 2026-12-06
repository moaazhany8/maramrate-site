import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, CalendarDays, Check, ChevronDown, Heart, ShieldCheck, Sparkles, Star } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { startLogin } from "@/const";

type DailyReview = {
  date: string;
  score: number;
  traits: string[];
  note: string;
  updatedAt?: string;
};

const STORAGE_KEY = "maram-daily-reviews-v2";
const LEGACY_STORAGE_KEY = "maram-daily-reviews-v1";
const traits = [
  "شوف حد ي",
  "جلنف من ١٠",
  "قلبها أبيض",
  "ضحكتها معدّية",
  "جدعة وقت اللزوم",
  "روحها حلوة",
  "بتسمع بجد",
  "وجودها يهوّن",
];

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function formatDate(dateKey: string, options: Intl.DateTimeFormatOptions = {}) {
  const date = new Date(`${dateKey}T12:00:00`);
  return new Intl.DateTimeFormat("ar-EG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...options,
  }).format(date);
}

function scoreLabel(score: number) {
  if (score === 10) return "تمام اوي من عشرة";
  if (score >= 8) return "يا سلام، تقييم يفتح النفس";
  if (score >= 6) return "حلوة… ونسيب مساحة للتحسين";
  if (score >= 4) return "يوم عادي، بكرة نراجع تاني";
  return "النهارده محتاج إعادة تصوير";
}

function readReviews(): Record<string, DailyReview> {
  try {
    const currentRaw = localStorage.getItem(STORAGE_KEY);
    const isLegacy = !currentRaw;
    const raw = currentRaw ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const normalized = Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(([, value]) => {
        if (!value || typeof value !== "object") return false;
        const review = value as Partial<DailyReview>;
        const maxScore = isLegacy ? 5 : 10;
        return isDateKey(review.date) && Number.isInteger(review.score) && (review.score ?? 0) >= 1 && (review.score ?? 0) <= maxScore;
      }).map(([date, value]) => {
        const review = value as DailyReview;
        return [date, {
          date: review.date,
          score: isLegacy ? review.score * 2 : review.score,
          traits: Array.isArray(review.traits) ? review.traits.filter((trait): trait is string => typeof trait === "string").slice(0, 12) : [],
          note: typeof review.note === "string" ? review.note.slice(0, 240) : "",
        }];
      }),
    ) as Record<string, DailyReview>;
    if (isLegacy && Object.keys(normalized).length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return {};
  }
}

export default function Home() {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const todayKey = localDateKey(currentDate);
  const utils = trpc.useUtils();
  const authQuery = trpc.auth.me.useQuery();
  const isSignedIn = Boolean(authQuery.data);
  const ownerAccessQuery = trpc.auth.ownerAccess.useQuery(undefined, { enabled: isSignedIn });
  const isOwner = ownerAccessQuery.data === true;
  const reviewsQuery = trpc.reviews.list.useQuery(undefined, { enabled: isOwner });
  const communityMineQuery = trpc.community.mine.useQuery({ date: todayKey }, { enabled: isSignedIn });
  const communityAllQuery = trpc.community.listAll.useQuery(undefined, { enabled: isOwner });
  const communitySubmitMutation = trpc.community.submit.useMutation();
  const saveReviewMutation = trpc.reviews.save.useMutation();
  const importLocalMutation = trpc.reviews.importLocal.useMutation();
  const localMigrationStarted = useRef(false);
  const reviews = useMemo<Record<string, DailyReview>>(
    () => Object.fromEntries((reviewsQuery.data ?? []).map((review) => [review.date, review])),
    [reviewsQuery.data],
  );
  const [score, setScore] = useState(0);
  const [hoverScore, setHoverScore] = useState(0);
  const [selectedTraits, setSelectedTraits] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  const [activeHistory, setActiveHistory] = useState<string | null>(null);

  useEffect(() => {
    const refreshDate = () => setCurrentDate(new Date());
    const timer = window.setInterval(refreshDate, 60_000);
    window.addEventListener("focus", refreshDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDate);
    };
  }, []);

  useEffect(() => {
    if (!isOwner || !reviewsQuery.isSuccess || localMigrationStarted.current) return;
    localMigrationStarted.current = true;

    const localReviews = Object.values(readReviews());
    const serverDates = new Set((reviewsQuery.data ?? []).map((review) => review.date));
    const missingReviews = localReviews.filter((review) => !serverDates.has(review.date));
    if (missingReviews.length === 0) {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Keep the server as the source of truth if browser storage is unavailable.
      }
      return;
    }

    importLocalMutation.mutate(missingReviews, {
      onSuccess: ({ imported }) => {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // The imported records remain safe in the database.
        }
        if (imported > 0) setNotice("نقلنا التقييمات القديمة لدفتر مرام الجديد.");
        void utils.reviews.list.invalidate();
      },
      onError: () => setNotice("ماقدرناش ننقل السجل القديم دلوقتي. جرّبي تحديث الصفحة."),
    });
  }, [isOwner, reviewsQuery.isSuccess, reviewsQuery.data, importLocalMutation, utils]);

  const todayReview = reviews[todayKey];
  const ownCommunityReview = communityMineQuery.data;
  const canEdit = isOwner ? reviewsQuery.isSuccess && !importLocalMutation.isPending : isSignedIn && communityMineQuery.isSuccess;

  useEffect(() => {
    if (isOwner && reviewsQuery.isSuccess) {
      setScore(todayReview?.score ?? 0);
      setSelectedTraits(todayReview?.traits ?? []);
      setNote(todayReview?.note ?? "");
    } else if (communityMineQuery.isSuccess) {
      setScore(ownCommunityReview?.score ?? 0);
      setSelectedTraits(ownCommunityReview?.traits ?? []);
      setNote(ownCommunityReview?.note ?? "");
    }
  }, [isOwner, reviewsQuery.isSuccess, todayReview, communityMineQuery.isSuccess, ownCommunityReview]);

  useEffect(() => {
    if (reviewsQuery.isError) setNotice("مش قادرين نوصل لدفتر التقييمات دلوقتي. جرّبي تحديث الصفحة.");
  }, [reviewsQuery.isError]);

  const history = useMemo(
    () => Object.values(reviews).sort((a, b) => b.date.localeCompare(a.date)),
    [reviews],
  );
  const weekCutoff = useMemo(() => {
    const date = new Date(`${todayKey}T12:00:00`);
    date.setDate(date.getDate() - 6);
    return localDateKey(date);
  }, [todayKey]);
  const weekReviews = history.filter((review) => review.date >= weekCutoff && review.date <= todayKey);
  const weeklyAverage = weekReviews.length
    ? (weekReviews.reduce((total, review) => total + review.score, 0) / weekReviews.length).toFixed(1)
    : "—";

  function toggleTrait(trait: string) {
    setSelectedTraits((current) =>
      current.includes(trait) ? current.filter((item) => item !== trait) : [...current, trait],
    );
    setNotice("");
  }

  function saveReview() {
    if (!isSignedIn) {
      if (authQuery.data === null) startLogin();
      else setNotice("بنتأكد من تسجيل الدخول قبل ما نفتح دفتر التقييمات.");
      return;
    }
    if (ownerAccessQuery.isError) {
      setNotice("ماقدرناش نتحقق من الحساب دلوقتي. حدّثي الصفحة وجرّبي تاني.");
      return;
    }
    if (!isOwner) {
      if (!communityMineQuery.isSuccess) {
        setNotice("بنتأكد من تقييمك النهارده. حدّثي الصفحة وجرّبي تاني.");
        return;
      }
      if (!score) {
        setNotice("اختاري رقم من ١ لـ ١٠ الأول.");
        return;
      }
      communitySubmitMutation.mutate({ date: todayKey, score, traits: selectedTraits, note: note.trim() }, {
        onSuccess: () => {
          void communityMineQuery.refetch();
          setNotice("اتحفظ تقييمك بنجاح! شكرًا إنك شاركتي.");
        },
        onError: () => setNotice("ماقدرناش نحفظ تقييمك دلوقتي. جرّبي تاني بعد شوية."),
      });
      return;
    }
    if (reviewsQuery.isError) {
      setNotice("دفتر التقييمات مش متاح دلوقتي. حدّثي الصفحة وجرّبي تاني.");
      return;
    }
    if (!reviewsQuery.isSuccess || importLocalMutation.isPending) {
      setNotice("ثواني بس، بنجهّز دفتر التقييمات.");
      return;
    }
    if (!score) {
      setNotice("اختاري رقم من ١ لـ ١٠ الأول—مرام مستنية الحكم النهائي.");
      return;
    }
    saveReviewMutation.mutate({ date: todayKey, score, traits: selectedTraits, note: note.trim() }, {
      onSuccess: () => {
        void utils.reviews.list.invalidate();
        setNotice(todayReview ? "اتحدّث تقييم النهارده—اللجنة وافقت." : "اتحفظ تقييم النهارده. مرام تكسب جولة تانية!");
      },
      onError: () => setNotice("ماقدرناش نحفظ التقييم في دفتر مرام. جرّبي تاني بعد شوية."),
    });
  }

  return (
    <main className="site-shell" dir="rtl">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="مرام، نجمة اليوم">
          <span className="brand-mark"><Star size={17} fill="currentColor" strokeWidth={1.5} /></span>
          <span className="brand-name">حكاية مرام<span className="brand-dot">.</span></span>
        </a>
        <div className="topbar-right">
          <span className="privacy-pill"><ShieldCheck size={14} /> يوميات خاصة</span>
          <a className="history-link" href="#history">السجل <ArrowDownLeft size={15} /></a>
        </div>
      </header>

      <section className="hero" id="top" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> دفتر تقدير يومي <span className="eyebrow-date">{formatDate(todayKey, { year: undefined })}</span></div>
          <h1 id="hero-title">كل يوم،<br /><span>حكاية حلوة</span><br />عن مرام.</h1>
          <p className="hero-description">كل يوم لجنة جديدة من شخص واحد: إنتِ. ادي مرام تقييم النهارده من ١ لـ ١٠، واكتبي محضر الجلسة لو حابة.</p>
          <a className="hero-cta" href="#today">ابدئي تقييم النهارده <ChevronDown size={16} /></a>
        </div>
        <div className="hero-art" aria-label="مرام نجمة صديقتها المفضلة">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <span className="orbit-star star-top"><Sparkles size={22} /></span>
          <span className="orbit-star star-side"><Star size={14} fill="currentColor" /></span>
          <div className="portrait-seal">
            <span className="seal-cap">نجمة كل يوم</span>
            <span className="seal-monogram">م</span>
            <span className="seal-name">مرام إسماعيل</span>
            <span className="seal-caption">من الحاجات الحلوة في الدنيا</span>
          </div>
          <div className="hero-note"><span>01</span><span>كل يوم حكاية<br />تستاهل تتسجل</span></div>
          <div className="hero-sparkle">✳</div>
        </div>
        <div className="hero-footnote"><span>مراميات — العدد اليومي</span><span>من صاحبتها، بكل الحب</span></div>
      </section>

      <section className="today-section" id="today" aria-labelledby="today-title">
        <div className="section-intro">
          <div className="section-kicker">تقييم النهارده <span>•</span> {formatDate(todayKey)}</div>
          <h2 id="today-title">نسخة مرام<br /><em>بتاعة النهارده.</em></h2>
          <p>التقييم يومي، واللجنة سرّية جدًا (يعني إنتِ وضميرك). اختاري رقمًا وسيبي ملاحظة للأرشيف.</p>
          <div className="live-stat">
            <span className="live-stat-icon"><Heart size={17} fill="currentColor" /></span>
            <span><strong>{history.length}</strong> {history.length === 1 ? "يوم" : "يوم"} اتسجلوا بحب</span>
          </div>
        </div>

        <div className="review-card">
          <div className="card-topline"><span><CalendarDays size={15} /> تقييم اليوم</span><span className="today-badge"><span /> {authQuery.isPending || (isSignedIn && ownerAccessQuery.isPending) || (isOwner && reviewsQuery.isPending) ? "بيتحمّل" : isOwner ? (todayReview ? "متسجل" : "جديد") : "خاص"}</span></div>
          {!isOwner && <div className="access-note" role="status">
            <p>{authQuery.isPending ? "بنتأكد من تسجيل الدخول…" : !isSignedIn ? "سجّلي الدخول بحساب Manus عشان تقدري تقيّمي مرام." : communityMineQuery.isPending ? "بنجهّز تقييم النهارده…" : "كل حساب يقدر يضيف تقييم واحد يوميًا ويعدّله."}</p>
            {!authQuery.isPending && !isSignedIn && <button className="access-login" type="button" onClick={startLogin}>دخول بحساب Manus</button>}
          </div>}
          <div className="card-question">مرام النهارده كام من عشرة؟</div>
          <div className="rating-grid" role="group" aria-label="اختاري تقييمًا من ١ إلى ١٠" onMouseLeave={() => setHoverScore(0)}>
            {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
              <button
                key={value}
                className={`rating-button ${score === value ? "is-selected" : ""} ${hoverScore === value ? "is-hovered" : ""}`}
                disabled={!canEdit}
                type="button"
                aria-label={`${new Intl.NumberFormat("ar-EG").format(value)} من ١٠`}
                aria-pressed={score === value}
                onMouseEnter={() => setHoverScore(value)}
                onFocus={() => setHoverScore(value)}
                onBlur={() => setHoverScore(0)}
                onClick={() => { setScore(value); setNotice(""); }}
              >{new Intl.NumberFormat("ar-EG").format(value)}</button>
            ))}
          </div>
          <div className="score-readout"><span className="score-caption">{score ? `${new Intl.NumberFormat("ar-EG").format(score)} / ١٠` : "اختاري رقمًا من ١ إلى ١٠"}</span><span className="score-mood" aria-live="polite">{score ? scoreLabel(score) : "من غير مجاملة… بس بالحب"}</span></div>

          <div className="card-divider" />
          <div className="field-heading"><span>إيه اللي ميّزها النهارده؟</span><small>اختاري كل اللي ينطبق</small></div>
          <div className="traits-list">
            {traits.map((trait) => (
              <button
                key={trait}
                type="button"
                className={`trait-chip ${selectedTraits.includes(trait) ? "selected" : ""}`}
                disabled={!canEdit}
                aria-pressed={selectedTraits.includes(trait)}
                onClick={() => toggleTrait(trait)}
              >{selectedTraits.includes(trait) && <Check size={13} />}{trait}</button>
            ))}
          </div>

          <label className="field-heading note-heading" htmlFor="daily-note"><span>كلمة منك ليها</span><small>اختياري</small></label>
          <textarea
            id="daily-note"
            className="note-input"
            disabled={!canEdit}
            value={note}
            maxLength={240}
            onChange={(event) => { setNote(event.target.value); setNotice(""); }}
            placeholder="مثلاً: مكالمتك النهارده جت في وقتها بالظبط…"
            rows={3}
          />
          <div className="note-footer"><span>{note.length} / 240</span><span>خليها ذكرى لطيفة</span></div>

          <button className="save-button" type="button" onClick={saveReview} disabled={authQuery.isPending || (isSignedIn && !canEdit) || (isOwner && !reviewsQuery.isSuccess && !reviewsQuery.isError) || saveReviewMutation.isPending || communitySubmitMutation.isPending || importLocalMutation.isPending}>
            <span>{saveReviewMutation.isPending || communitySubmitMutation.isPending ? "بيتحفظ..." : authQuery.isPending ? "بنتأكد من الحساب..." : !isSignedIn ? "دخول Manus مطلوب للحفظ" : isOwner ? reviewsQuery.isError ? "تعذر تحميل الدفتر" : todayReview ? "تحديث تقييم النهارده" : "حفظ تقييم النهارده" : ownCommunityReview ? "تحديث تقييمك النهارده" : "حفظ تقييمك النهارده"}</span>
            <span className="save-icon"><Check size={17} /></span>
          </button>
          <div className="privacy-note"><ShieldCheck size={13} /> كل حساب مسجل يقدر يقيّم مرة كل يوم؛ مرام بتوصلها رسالة بريد بكل تقييم.</div>
          <div className={`notice ${notice ? "visible" : ""}`} role="status" aria-live="polite">{notice}</div>
        </div>
      </section>

      <section className="memory-section" id="history" aria-labelledby="history-title">
        <div className="memory-heading">
          <div>
            <div className="section-kicker">ذاكرة صغيرة، بتكبر كل يوم</div>
            <h2 id="history-title">أيام <em>مرام.</em></h2>
          </div>
          <div className="week-stat"><span className="week-number">{weeklyAverage}</span><span>متوسط آخر ٧ أيام<br /><small>{weekReviews.length ? `${weekReviews.length} ${weekReviews.length === 1 ? "تقييم" : "تقييمات"} مسجلة` : "لسه بنستنى أول ذكرى"}</small></span></div>
        </div>
        {!isOwner ? (
          <div className="empty-history"><span className="empty-icon"><ShieldCheck size={21} /></span><span><strong>{authQuery.isPending || (isSignedIn && ownerAccessQuery.isPending) ? "بنفتح دفتر مرام…" : "السجل خاص بصاحب الموقع."}</strong><small>{!isSignedIn ? "سجّلي الدخول بحساب Manus لعرض يوميات مرام." : "التقييمات لا تظهر إلا للحساب المصرح به."}</small></span></div>
        ) : history.length === 0 ? (
          <div className="empty-history"><span className="empty-icon"><CalendarDays size={21} /></span><span><strong>لسه أول صفحة مستنياكي.</strong><small>احفظي تقييم النهارده، وهيبدأ سجل مرام يكبر يوم ورا يوم.</small></span><a href="#today">ابدئي من هنا <ArrowDownLeft size={14} /></a></div>
        ) : (
          <div className="history-layout">
            <div className="history-list" aria-label="قائمة التقييمات السابقة">
              {history.map((review, index) => (
                <button
                  key={review.date}
                  type="button"
                  className={`history-row ${activeHistory === review.date ? "active" : ""}`}
                  onClick={() => setActiveHistory(activeHistory === review.date ? null : review.date)}
                  aria-expanded={activeHistory === review.date}
                >
                  <span className="history-index">{String(history.length - index).padStart(2, "0")}</span>
                  <span className="history-date">{formatDate(review.date, { weekday: undefined, year: undefined })}</span>
                  <span className="history-stars"><Star size={12} fill="currentColor" /></span>
                  <span className="history-score">{review.score} / 10</span>
                  <ChevronDown className="history-chevron" size={16} />
                </button>
              ))}
            </div>
            <div className="history-detail">
              {activeHistory && reviews[activeHistory] ? (
                <>
                  <span className="detail-kicker">من الأرشيف <span>•</span> {formatDate(activeHistory)}</span>
                  <div className="detail-score">{reviews[activeHistory].score}<span> / 10</span></div>
                  <p className="detail-mood">{scoreLabel(reviews[activeHistory].score)}</p>
                  <div className="detail-traits">{reviews[activeHistory].traits.length ? reviews[activeHistory].traits.map((trait) => <span key={trait}>{trait}</span>) : <span>يوم من غير صفات مختارة</span>}</div>
                  {reviews[activeHistory].note && <blockquote>“{reviews[activeHistory].note}”</blockquote>}
                </>
              ) : (
                <>
                  <span className="detail-kicker">لقطة من كل يوم</span>
                  <div className="detail-ornament"><span>م</span><Sparkles size={22} /></div>
                  <p>كل تقييم حكاية صغيرة عن حاجة حلوة حصلت.</p>
                  <small>اضغطي على أي يوم عشان تفتكري تفاصيله.</small>
                </>
              )}
            </div>
          </div>
        )}
        {isOwner && (communityAllQuery.data?.length ?? 0) > 0 && <div className="community-inbox">
          <h3>تقييمات الناس لمرام</h3>
          {(communityAllQuery.data ?? []).map((item) => <article className="community-rating" key={item.id}>
            <div><strong>{item.reviewerName}</strong><small>{formatDate(item.date)} · {new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" }).format(new Date(item.createdAt))}</small></div>
            <b>{item.score} / 10</b>
            {item.traits.length > 0 && <p>{item.traits.join(" · ")}</p>}
            {item.note && <blockquote>“{item.note}”</blockquote>}
          </article>)}
        </div>}
        {isOwner && history.length > 0 && <div className="history-bottom"><span><ShieldCheck size={15} /> السجل محفوظ في قاعدة بيانات الموقع</span></div>}
      </section>

      <footer className="footer">
        <a className="brand footer-brand" href="#top"><span className="brand-mark"><Star size={15} fill="currentColor" /></span><span className="brand-name">حكاية مرام<span className="brand-dot">.</span></span></a>
        <p>اتعمل بحب، لمرام إسماعيل.</p>
        <span className="footer-year">مراميات <span>✳</span> يوم بيوم</span>
      </footer>
    </main>
  );
}
