package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net"
	"net/http"
	"reflect"
	"sync"
	"time"
)

// Latest decoded packet, shared between the UDP reader and the web handler
var (
	mu     sync.RWMutex
	latest Telemetry
	seq    uint64 // goes up by one for every packet, so we only send new ones
)

func telemetryHandler(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", 500)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	// Let the Vite dev server (npm run dev) read the stream; no other sites
	w.Header().Set("Access-Control-Allow-Origin", "http://localhost:5173")

	ticker := time.NewTicker(time.Second / 60)
	defer ticker.Stop()
	var lastSent uint64

	for {
		select {
		case <-r.Context().Done():
			return
		case <-ticker.C:
			mu.RLock()
			t, n := latest, seq
			mu.RUnlock()
			if n == lastSent {
				continue // no new packet (game paused or not running)
			}
			lastSent = n

			// The HUD reads the whole struct, using the Go field names as keys
			data, err := json.Marshal(t)
			if err != nil {
				continue
			}
			fmt.Fprintf(w, "data: %s\n\n", data)
			flusher.Flush()
		}
	}
}

// clean replaces NaN/Inf numbers (which JSON can't hold) with 0
func clean(t *Telemetry) {
	v := reflect.ValueOf(t).Elem()
	for i := 0; i < v.NumField(); i++ {
		if f := v.Field(i); f.Kind() == reflect.Float32 {
			if x := f.Float(); math.IsNaN(x) || math.IsInf(x, 0) {
				f.SetFloat(0)
			}
		}
	}
}

func main() {
	// Read game telemetry in the background
	go listenUDP()

	// Serve the HUD (web/ folder) and the live data stream
	http.Handle("/", http.FileServer(http.Dir("web")))
	http.HandleFunc("/telemetry", telemetryHandler)

	fmt.Println("Dashboard on http://localhost:8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}

func listenUDP() {
	// Assigns the incoming traffic protocol and port
	addr, err := net.ResolveUDPAddr("udp", ":9999")

	if err != nil {
		log.Fatal(err)
	}
	// Listens incoming UDP packets
	conn, err := net.ListenUDP("udp", addr)
	if err != nil {
		log.Fatal(err)
	}
	defer conn.Close()

	fmt.Println("Listening on :9999")

	// Buffer which holds incoming packets (bigger than 324 so larger packets aren't dropped)
	buf := make([]byte, 1024)

	// Loops forever and reads one packet at a time
	for {
		// if there is a error or packet is smaller than 324 it ignores it and wait for another
		n, _, err := conn.ReadFromUDP(buf)
		if err != nil || n < 324 {
			continue
		}

		var t Telemetry

		// Takes packet bytes and makes them readable
		reader := bytes.NewReader(buf[:n])

		//Takes raw bytes and fills the telemetry struct
		if err := binary.Read(reader, binary.LittleEndian, &t); err != nil {
			log.Println("decode error", err)
			continue
		}
		clean(&t)

		// Save it so the web handler can send it to the browser
		mu.Lock()
		latest = t
		seq++
		mu.Unlock()
	}
}
