import { useEffect, useRef, type CSSProperties } from "react";
import { Link, useParams } from "react-router";
import { Masthead, Paper, paperDate } from "../components/News/Paper";
import { NoteText } from "../components/TaskTree/NoteText";
import type { Feature, Project } from "../lib/news";
import { CHANGELOG, FEATURES, PROJECTS } from "../lib/newsContent";
import { markNewsSeen } from "../lib/newsSeen";

const SECTIONS = [
  ["projects", "Projects"],
  ["stories", "Community"],
] as const;

/**
 * A feature as the issue's lead article. The commits it gathers aren't listed under it: they only stay out of the
 * changelog.
 */
function Article({ feature }: { feature: Feature }) {
  return (
    <section className="space-y-2 after:block after:clear-both" data-news-feature={feature.slug}>
      <h2 className="news-heading text-xl sm:text-2xl">{feature.title}</h2>
      <p className="news-dateline">
        No. {feature.issue}
        {feature.date && ` · ${paperDate(feature.date)}`}
      </p>
      {/* Its photo on the right, the text running round it and on under it, as in a paper; without one of its own, the
          paper itself, drawn big. */}
      <figure className="float-right mb-2 ml-4 w-32 space-y-1 sm:w-56" {...(!feature.image && { "aria-hidden": true })}>
        {feature.image ? (
          <img src={feature.image} alt={feature.caption} className="w-full [image-rendering:pixelated]" data-news-feature-photo />
        ) : (
          <div className="flex h-24 items-center justify-center sm:h-36">
            <span className="tab-icon tab-icon-newspaper !size-[calc(28*var(--u))] !bg-size-[calc(25*var(--u))] max-w-full sm:!size-[calc(42*var(--u))] sm:!bg-size-[calc(38*var(--u))]" />
          </div>
        )}
        {(feature.caption || !feature.image) && <figcaption className="news-dateline text-center">{feature.caption || "Fresh off the press"}</figcaption>}
      </figure>
      {/* A plain block, not the note's own flow-root, so its lines wrap round the photo. */}
      {feature.body && <NoteText text={feature.body} className="!block text-sm" />}
      {/* Its last line, when it has one: the whole sentence leads to its page. */}
      {feature.link && (
        <p className="text-center text-sm">
          <Link to={feature.link} data-news-feature-link>
            {feature.linkText}
          </Link>
        </p>
      )}
    </section>
  );
}

/** The issue before and after this one, if there are, and every issue, newest first, each a link to it. */
function BackIssues({ issue }: { issue: number }) {
  const older = FEATURES.find((feature) => feature.issue === issue - 1);
  const newer = FEATURES.find((feature) => feature.issue === issue + 1);
  return (
    <div className="space-y-4">
      {(older || newer) && (
        <nav className="flex flex-wrap gap-2" aria-label="Issues">
          {older && (
            <Link to={`/news/${older.issue}`} className="news-button" title={older.title}>
              ‹ No. {older.issue}
            </Link>
          )}
          {newer && (
            <Link to={`/news/${newer.issue}`} className="news-button ml-auto" title={newer.title}>
              No. {newer.issue} ›
            </Link>
          )}
        </nav>
      )}
      {FEATURES.length > 1 && (
        <section id="issues" className="news-section scroll-mt-20 space-y-2 p-3 text-sm" data-news-issues>
          <h3 className="news-dateline">Archive</h3>
          <ol className="space-y-1">
            {FEATURES.map((feature) => (
              <li key={feature.slug}>
                <Link
                  to={`/news/${feature.issue}`}
                  className={`flex gap-3 !no-underline hover:!underline ${feature.issue === issue ? "font-bold" : ""}`}
                  aria-current={feature.issue === issue ? "page" : undefined}
                >
                  <span className="news-dateline w-16 flex-none pt-0.5 whitespace-nowrap">No. {feature.issue}</span>
                  <span className="min-w-0 flex-1">{feature.title}</span>
                  {feature.date && <span className="news-dateline hidden flex-none pt-0.5 sm:inline">{paperDate(feature.date)}</span>}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/**
 * The commits no article is about, a day each, newest first, in a hole punched out of the front page (the back of the
 * page shows through it): scrolls inside it, as a long list would.
 */
function Changelog() {
  return (
    <aside className="news-hole space-y-3 self-start" aria-label="Changelog" data-news-changelog>
      <h2 className="news-title text-center">Changelog</h2>
      {CHANGELOG.length === 0 ? (
        <p className="news-soft text-center text-xs">The changelog comes with the app's build: none was found in this one.</p>
      ) : (
        <div className="max-h-[36rem] space-y-4 overflow-y-auto pr-1">
          {CHANGELOG.map((day) => (
            <section key={day.date} className="space-y-1 text-sm">
              <h3 className="news-dateline news-halftone py-1 text-center">
                <span className="bg-[var(--back)] px-1">{paperDate(day.date)}</span>
              </h3>
              <ul className="space-y-1">
                {day.commits.flatMap((commit) =>
                  commit.points.map((point, i) => (
                    <li key={`${commit.hash}-${i}`} className="flex gap-2">
                      <span aria-hidden className="note-bullet" />
                      {point}
                    </li>
                  )),
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
    </aside>
  );
}

/**
 * One of the devs' other projects: a whole section on paper of its own, its logo on top, or its name on a flat band of
 * its colour. Its picture is drawn at its own size.
 */
function ProjectSection({ project }: { project: Project }) {
  return (
    <section
      className="news-project space-y-3 p-2"
      style={{ ...(project.color && { "--project": project.color }), ...(project.accent && { "--news-red": project.accent }) } as CSSProperties}
      data-news-project={project.slug}
    >
      {project.logo ? (
        <h3>
          <img src={project.logo} alt={project.name} className="news-logo mx-auto" />
        </h3>
      ) : (
        <h3 className="news-title news-panel !text-[24px]" style={project.color ? { background: project.color } : undefined}>
          {project.name}
        </h3>
      )}
      <div className={project.image ? "grid items-start gap-4 sm:grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_minmax(0,1fr)_auto]" : ""}>
        {project.image && <img src={project.image} alt={project.name} className="mx-auto max-w-full [image-rendering:pixelated]" />}
        <div className="space-y-3">
          {project.tagline && <p className="text-center text-sm italic">{project.tagline}</p>}
          {project.body && <NoteText text={project.body} className="text-center text-sm" />}
          {(project.url || project.form) && (
            <div className="flex flex-wrap justify-center gap-2">
              {project.url && (
                <a href={project.url} target="_blank" rel="noopener noreferrer" className="news-button">
                  Visit {project.name}
                </a>
              )}
              {project.form && (
                <a href={project.form} target="_blank" rel="noopener noreferrer" className="news-button">
                  Sign up
                </a>
              )}
            </div>
          )}
        </div>
        {/* On a wide page, the text as far from the right as the picture puts it from the left: an unseen copy of it. */}
        {project.image && <img src={project.image} alt="" aria-hidden className="invisible hidden lg:block" />}
      </div>
    </section>
  );
}

/**
 * The News page (opened from the News box on the user's page): a newspaper of what's new in Donegeon (the features
 * written up in news/features, one an issue, the rest of the git log as a changelog), the devs' other projects, and
 * the story events. `/news` is the latest issue, `/news/<number>` a back issue.
 */
export function NewsPage() {
  // Opened, every article is read: no more NEW stamp, nothing in the bell.
  useEffect(() => markNewsSeen(), []);
  const { issue: asked } = useParams();
  const lead = asked === undefined ? FEATURES[0] : FEATURES.find((feature) => String(feature.issue) === asked);
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  // Another issue picked: its article from the top.
  const shown = useRef(lead?.issue);
  useEffect(() => {
    if (shown.current !== lead?.issue) go("whats-new");
    shown.current = lead?.issue;
  }, [lead?.issue]);
  const sections = FEATURES.length > 1 ? [...SECTIONS, ["issues", "Archive"] as const] : SECTIONS;

  return (
    <Paper label="News">
      <Masthead
        issue={lead?.issue}
        // Each issue, the latest too, is dated the day it came out (today only when there is none yet).
        day={lead?.date}
        links={sections.map(([id, label]) => (
          <button key={id} type="button" className="uppercase hover:underline" onClick={() => go(id)}>
            {label}
          </button>
        ))}
      />
      <div id="whats-new" className="scroll-mt-20 gap-6 space-y-6 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)] lg:space-y-0" data-text="box">
        <div>
          {lead ? (
            <Article feature={lead} />
          ) : asked !== undefined ? (
            <p className="news-soft text-sm">
              There is no issue No. {asked}. <Link to="/news">The latest one</Link>
            </p>
          ) : (
            <p className="news-soft text-sm">No articles yet: what's new is in the changelog.</p>
          )}
        </div>
        <Changelog />
      </div>
      {PROJECTS.length > 0 && (
        <div id="projects" className="news-section scroll-mt-20 space-y-4 p-4 sm:p-6" data-text="box">
          <h2 className="news-title text-center sm:!text-[72px]">From the same desk</h2>
          {PROJECTS.map((project) => (
            <ProjectSection key={project.slug} project={project} />
          ))}
        </div>
      )}
      <div id="stories" className="scroll-mt-20 space-y-4" data-text="box">
        <h2 className="news-title text-center">Community corner</h2>
        {/* Secret Santa (the line is the user's): straight to the user's own group, whose page is the link to share. */}
        <div className="news-section mx-auto max-w-xl space-y-2 p-4 text-center" data-news-corner>
          <h3 className="news-heading">Secret Santa</h3>
          <p className="text-sm">Try out your Secret Santa in Donegeon</p>
          <Link to="/secretsanta" className="news-button inline-block" data-news-santa>
            Secret Santa
          </Link>
        </div>
      </div>
      {/* The other issues, at the very bottom: the one before and after, and all of them. */}
      {FEATURES.length > 1 && <BackIssues issue={lead?.issue ?? 0} />}
    </Paper>
  );
}
