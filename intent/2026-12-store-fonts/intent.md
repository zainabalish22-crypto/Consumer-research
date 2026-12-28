# Fonts stored in the project: intent

**What.** The site's five fonts become files of the project, so that no build needs Google.

**Why.** On 2026-12-28 GitHub's build of pull request 6 failed while downloading the fonts, although the code was fine; run again, it passed. The same can stop a deploy of the live site.

**Who asked.** Husain, 2026-12-28: "Store the fonts".

**Done when.** A build passes with Google unreachable, and every page looks and loads as before in English and Arabic.

**Not part of this.** New fonts, other weights, or a change to how any page looks.
