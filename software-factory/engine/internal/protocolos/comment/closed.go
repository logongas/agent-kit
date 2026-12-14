package comment

// ClosedData es «Cerrado» o «Cerrado sin fusionar».
type ClosedData struct {
	Issue int
	// Branch es la rama del issue; vacía (solo en «Cerrado sin fusionar»), se nombra issue_<N>_*.
	Branch    string
	DevBranch string
	SHA       string // el del squash subido (Cerrado)
	Title     string // el del issue (Cerrado)
	// BranchKept: la rama se conserva porque ha cambiado después de la comprobación (Cerrado).
	BranchKept bool
	// BranchSHA es el de la rama en GitHub, si se conserva; en «Cerrado sin fusionar», vacío si no está.
	BranchSHA string
	RoundURL  string // la ronda en la que se ha pedido (Cerrado sin fusionar)
	Telemetry string // telemetry.ClosedBlock, con su marca
}

func (x *texts) Closed(d ClosedData) string {
	d.Title = line(d.Title)
	return Publish(x.render("cerrado", d))
}

func (x *texts) ClosedUnmerged(d ClosedData) string {
	return Publish(x.render("cerrado-sin-fusionar", d))
}
