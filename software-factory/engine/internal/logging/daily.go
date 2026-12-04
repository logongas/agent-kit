package logging

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	dayLayout = "2006-01-02"
	// keepDays: los engine-AAAA-MM-DD.log de un día anterior a hoy menos keepDays se borran.
	keepDays = 30
)

// dailyFile escribe en dir/engine.log y, al primer Write de un día nuevo, lo renombra a
// engine-<día del contenido>.log y abre otro. El día sale del reloj real (time.Now); las pruebas
// lo mueven con testing/synctest.
type dailyFile struct {
	dir  string
	file *os.File // nil entre la rotación y el primer open que funcione
	// día al que pertenece engine.log (el de su contenido, o hoy si se va a abrir otro); vacío si se
	// abrió vacío y aún no se ha escrito
	day string
}

var _ io.WriteCloser = (*dailyFile)(nil)

func openDailyFile(dir string) (*dailyFile, error) {
	d := &dailyFile{dir: dir}
	if err := d.open(); err != nil {
		return nil, err
	}
	info, err := d.file.Stat()
	if err != nil {
		return nil, errors.Join(fmt.Errorf("leer el log: %w", err), d.file.Close())
	}
	// Un engine.log de otro arranque es del día en que se escribió por última vez.
	if info.Size() > 0 {
		d.day = info.ModTime().Format(dayLayout)
	}
	return d, nil
}

func (d *dailyFile) Write(p []byte) (int, error) {
	today := time.Now().Format(dayLayout)
	// En cuanto engine.log está renombrado se apunta el día: si no, el siguiente Write volvería a
	// rotar y machacaría el log del día anterior. Los fallos de después (cerrar el viejo, borrar los
	// de hace más de 30 días) no paran la línea.
	var after error
	if d.day != "" && d.day != today {
		// Sin engine.log no hay nada que rotar: lo han borrado a mano, o una rotación anterior lo
		// renombró y no pudo abrir otro. Tomarlo como error dejaría el fichero sin log para siempre.
		err := os.Rename(d.path(), filepath.Join(d.dir, "engine-"+d.day+".log"))
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			return 0, fmt.Errorf("rotar el log del %s: %w", d.day, err)
		}
		after = errors.Join(d.Close(), d.removeOld())
		d.file = nil
	}
	d.day = today
	// Sin fichero (si no se pudo abrir tras rotar), se vuelve a intentar en cada Write.
	if d.file == nil {
		if err := d.open(); err != nil {
			return 0, errors.Join(err, after)
		}
	}
	n, err := d.file.Write(p)
	return n, errors.Join(err, after)
}

func (d *dailyFile) Close() error {
	if d.file == nil {
		return nil
	}
	return d.file.Close()
}

func (d *dailyFile) path() string { return filepath.Join(d.dir, "engine.log") }

func (d *dailyFile) open() error {
	f, err := os.OpenFile(filepath.Clean(d.path()), os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o600)
	if err != nil {
		return fmt.Errorf("abrir el log: %w", err)
	}
	d.file = f
	return nil
}

// removeOld borra los engine-AAAA-MM-DD.log de más de keepDays días. La edad sale del nombre y no
// de la fecha del fichero, que cambiaría con solo tocarlo.
func (d *dailyFile) removeOld() error {
	entries, err := os.ReadDir(d.dir)
	if err != nil {
		return fmt.Errorf("leer la carpeta del log: %w", err)
	}
	oldest := time.Now().AddDate(0, 0, -keepDays).Format(dayLayout)
	var errs []error
	for _, e := range entries {
		day, ok := strings.CutPrefix(e.Name(), "engine-")
		day, ok2 := strings.CutSuffix(day, ".log")
		if !ok || !ok2 {
			continue
		}
		// AAAA-MM-DD se ordena como texto igual que como fecha.
		if _, err := time.Parse(dayLayout, day); err != nil || day >= oldest {
			continue
		}
		if err := os.Remove(filepath.Join(d.dir, e.Name())); err != nil {
			errs = append(errs, fmt.Errorf("borrar el log viejo %s: %w", e.Name(), err))
		}
	}
	return errors.Join(errs...)
}
