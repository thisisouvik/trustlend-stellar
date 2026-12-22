# Dashboard layout on narrow screens

The dashboard uses two different row layouts. Only the tables inherit the
640px minimum width in [globals.css](../app/globals.css).

| Component | Layout in the source |
| --- | --- |
| [Marketplace](../components/dashboard/lender/LoanMarketplace.tsx), [admin loans](../app/dashboard/admin/loans/page.tsx) and [admin users](../components/dashboard/admin/AdminUsersTable.tsx) | A table sits inside a wrapper with horizontal scrolling enabled. |
| [Borrower history](../components/dashboard/borrower/TransactionList.tsx) and [lender history](../components/dashboard/lender/LenderTransactionList.tsx) | Rows use wrapping flex containers. Some individual links keep their labels on one line. |
| [Workspace frame](../components/dashboard/WorkspaceFrame.tsx) | The mobile drawer uses a native dialog. The desktop sidebar uses an aside. Both render the same navigation content. |

## What the widths mean

At a 375px viewport, a 640px table is at least 265px wider than the screen.
Page padding can increase that difference. The wrapper can scroll internally
while the document still fits the viewport. Document overflow and content
hidden beyond the visible part of a table are separate accessibility concerns.

The drawer close button uses `h-8 w-8`. With the default Tailwind spacing
and a 16px root font size, that corresponds to 32 by 32 CSS pixels. The
target in issue #548 is 44 by 44 CSS pixels.

These observations describe the source at `71c3721`. Actual element sizes
and page overflow have not been measured in a browser.
