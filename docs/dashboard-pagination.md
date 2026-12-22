# Dashboard pagination

The dashboards store the current position in two places. Server-rendered
pages read it from the URL. The transaction list components keep it in React
state, so copying the page URL does not capture how far the list has loaded.

| View | Position | Navigation |
| --- | --- | --- |
| [Marketplace](../app/dashboard/lender/marketplace/page.tsx) | One URL cursor | First page and Next page preserve the current sort, duration and reputation filters. First page returns to the beginning, even from page three or later. |
| [Admin users](../app/dashboard/admin/users/page.tsx) | Numbered URL page | Previous and Next use a server-side offset. The status totals cover all users, even when only one page is visible. |
| [Admin loans](../app/dashboard/admin/loans/page.tsx) | Two URL cursors | Loans and repayments have independent positions on the same page. |
| [Borrower history](../components/dashboard/borrower/TransactionList.tsx) and [lender history](../components/dashboard/lender/LenderTransactionList.tsx) | Component state | Each list observes a marker near its end and appends the next batch of rows. |

This describes the source at `71c3721`. It does not establish how quickly the
pages render with 1,000 rows or whether browser history restores scroll position.
