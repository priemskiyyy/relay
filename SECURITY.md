# Security

Report a vulnerability privately through [GitHub's private vulnerability reporting](https://github.com/priemskiyyy/relay/security/advisories/new), not in a public issue. Include the version, the driver, and the smallest example that shows the problem, with keys, addresses and personal data removed.

An input is stored as readable JSON in the table `jobs` of your database, and stays there until `forget` removes it. Jobs that failed, and those that are unique `"forever"`, stay longer. Put the id of a thing into an order and not the thing itself, and no password or token at all. The reason of a job that failed is the message of what your handler threw, so it can hold what your services say about your customers.

A webhook is stored whole, with everything that its sender wrote about your customers. `forget` removes it when it has been done for 90 days, or for as long as `keep` says, and one that failed stays until somebody replays or dismisses it. The secrets of the senders are never stored.
