package comment

// ClosedData es «Cerrado» o «Cerrado sin fusionar».
type ClosedData struct {
	Issue     int
	DevBranch string
	SHA       string // el del squash subido (Cerrado)
	Title     string // el del issue (Cerrado)
	// BranchKept: issue-N se conserva porque ha cambiado después de la comprobación (Cerrado).
	BranchKept bool
	BranchSHA  string // issue-N, si se conserva
	RoundURL   string // la ronda en la que se ha pedido (Cerrado sin fusionar)
	Telemetry  string // telemetry.ClosedBlock, con su marca
}

func (x *texts) Closed(d ClosedData) string {
	d.Title = line(d.Title)
	return Publish(x.render("cerrado", d))
}

func (x *texts) ClosedUnmerged(d ClosedData) string {
	return Publish(x.render("cerrado-sin-fusionar", d))
}
