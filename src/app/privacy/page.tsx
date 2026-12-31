import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/logo";

export const metadata: Metadata = { title: "Privacy" };

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="drawer grid gap-3 p-5 lg:grid-cols-[16rem_1fr] lg:gap-10">
      <h2 className="display text-[1.4rem]">{title}</h2>
      <div className="flex max-w-2xl flex-col gap-3 text-[17px] [&_strong]:font-semibold">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Link href="/" aria-label="Readmoth, start page">
          <Wordmark />
        </Link>
        <Link href="/library" className="link py-2">
          Your library
        </Link>
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-3 px-4 pt-4 pb-20 sm:px-6">
        <div className="flex flex-col gap-3 pb-6">
          <h1 className="display text-[2.4rem] sm:text-[3.25rem]">What Readmoth keeps, and who sees it</h1>
          <p className="max-w-xl text-[19px] leading-snug">Readmoth needs to know about your books and how to email you. There are no ads and no tracking, and your data isn&apos;t sold.</p>
          <p className="data">Updated 30 December 2026</p>
        </div>

        <Part title="What's stored">
          <p>
            <strong>Your email address</strong>, to send sign-in links and, if you leave them on, loan reminders. If you connect a Google account, its ID and sign-in tokens. If you set a password, a scrambled version of it that can&apos;t be turned back into the password.
          </p>
          <p>
            <strong>Your library</strong>: the books you add, your rooms and shelves, reading status, dates, ratings, reviews, notes, lists, challenges, and the names you type when you lend a book out.
          </p>
          <p>
            <strong>Your profile</strong>, if you make one: name, handle, a line about you and genres you love. Handles you had before stay reserved, so old links never lead to someone else.
          </p>
          <p>
            <strong>Your friends</strong>, requests waiting for an answer, who invited you, and readers you&apos;ve blocked.
          </p>
          <p>
            <strong>Shelf photos</strong> you snap, only while you check what was read: each photo is deleted as soon as you add the books, or after seven days if you never finish.
          </p>
          <p>
            <strong>Feedback</strong> you send, with the page you sent it from.
          </p>
          <p>To keep you signed in, Readmoth sets one cookie and stores the browser and IP address of each sign-in. To keep the free snap limit fair, it counts how many snaps you make each month.</p>
        </Part>

        <Part title="What other readers see">
          <p>
            <strong>Any signed-in reader who has your handle</strong> can open your profile: your name, handle, what you wrote about yourself, your badges, the month you joined and your moth. There is no list of readers to browse.
          </p>
          <p>
            <strong>Your moth</strong> is drawn from the books you&apos;ve finished. It gives away how many you&apos;ve read, which genres you read most and in how many languages. It doesn&apos;t name any book.
          </p>
          <p>
            <strong>Friends</strong> also see the books you&apos;re reading and the ones you&apos;ve just finished, with dates. They don&apos;t see your ratings, reviews, notes, shelves or the rest of your library. If you lend a friend a book through Readmoth, they see its title and when it&apos;s due back.
          </p>
          <p>
            <strong>In a challenge</strong>, the others see your first name or handle, your moth, your progress and the books on your bingo card. In a reading list challenge they see which of its books you&apos;ve finished. If you write your own squares or theme, they see those words too. Leaving a challenge removes you from it.
          </p>
          <p>
            <strong>Lists</strong> are private until you share them. People you share one with see its books and that it&apos;s from you. With a public link, anyone who has it can read the list, without your name on it, until you turn it off.
          </p>
          <p>
            <strong>Your email address</strong> is never shown to other readers. Without a name or handle you show up as “A reader”.
          </p>
          <p>
            <strong>Unfriending</strong> someone ends the lists you share with each other. <strong>Blocking</strong> someone also stops requests and hides your profiles from each other. They aren&apos;t told about either. In a challenge you&apos;re both in, neither of you sees the other.
          </p>
        </Part>

        <Part title="Where it lives">
          <p>
            On one server in Stockholm, run by <strong>Fly.io</strong>. The disk is encrypted and backed up daily; backups are kept for five days.
          </p>
        </Part>

        <Part title="Companies that help">
          <p>
            <strong>Anthropic</strong> reads the spines in your shelf photos. The photo is sent to its API for that one task, under terms that don&apos;t allow it to be used for training models.
          </p>
          <p>
            It also helps with challenges. To tell which books fit, it&apos;s given the title, author, year and subjects of books, without saying whose they are. If you describe a theme or write your own bingo square, it gets those words. Your name, ratings, reviews and notes are never sent.
          </p>
          <p>
            Anthropic deletes what it&apos;s sent, photos included, within 30 days. It can keep something longer if the law requires it, or for up to two years if its safety systems flag it.
          </p>
          <p>
            <strong>Resend</strong> sends the emails, from its servers in Ireland. It sees your email address and what the email says.
          </p>
          <p>
            <strong>Open Library</strong> (the Internet Archive) is the book catalogue. Readmoth&apos;s server looks titles and ISBNs up there without saying who&apos;s asking. Book covers load straight from Open Library, so your browser does connect to it.
          </p>
          <p>
            <strong>Google Books</strong> fills in what Open Library doesn&apos;t have: books, descriptions, covers and page counts. The server sends only titles, authors, ISBNs and what&apos;s typed into the book search, without saying who&apos;s asking. Covers from Google load in your browser.
          </p>
        </Part>

        <Part title="Your choices">
          <p>
            <strong>Take it with you.</strong> Under You, Export gives you your library as a CSV that Goodreads, The StoryGraph and Hardcover can read, and a full backup with everything else.
          </p>
          <p>
            <strong>Delete it.</strong> Under You, Delete account removes your library, profile, friendships, any photos still waiting and your sign-in details immediately. Copies in backups disappear within five days. Challenges you started with others carry on without you. Books you typed in yourself go too, unless another reader has them. Two things stay, tied to nobody: catalogue entries for published books, and your handle, so nobody else can take it.
          </p>
          <p>
            Questions about your data? Use{" "}
            <Link href="/feedback?from=/privacy" className="link">
              Send feedback
            </Link>{" "}
            once you&apos;re signed in, or email{" "}
            <a href="mailto:hello@readmoth.app" className="link">
              hello@readmoth.app
            </a>
            .
          </p>
        </Part>
      </main>
    </div>
  );
}
