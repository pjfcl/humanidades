;; Script Chez Scheme para Varredura Recursiva e Geração de Manifesto Duplo (manifest.json e manifest-all.json)
;; Scriptorium Digital - paulolopes.org
(import (chezscheme))

(define (read-file-string filepath)
  (guard (con [else #f])
    (call-with-input-file filepath
      (lambda (p) (get-string-all p)))))

(define (strip-bom-and-cr s)
  (let* ((len (string-length s))
         (start (if (and (> len 0) (char=? (string-ref s 0) #\xFEFF)) 1 0))
         (out (open-output-string)))
    (let loop ((i start))
      (if (= i len)
          (get-output-string out)
          (let ((c (string-ref s i)))
            (unless (char=? c #\return)
              (write-char c out))
            (loop (+ i 1)))))))

(define (split-lines str)
  (let ((len (string-length str)))
    (let loop ((i 0) (start 0) (acc '()))
      (cond
        ((= i len)
         (reverse (cons (substring str start len) acc)))
        ((char=? (string-ref str i) #\newline)
         (loop (+ i 1) (+ i 1) (cons (substring str start i) acc)))
        (else
         (loop (+ i 1) start acc))))))

(define (string-trim-both s)
  (let* ((len (string-length s))
         (start (let loop ((i 0))
                  (if (and (< i len) (char-whitespace? (string-ref s i)))
                      (loop (+ i 1))
                      i)))
         (end (let loop ((i (- len 1)))
                (if (and (>= i start) (char-whitespace? (string-ref s i)))
                    (loop (- i 1))
                    (+ i 1)))))
    (substring s start end)))

(define (strip-quotes s)
  (let* ((t (string-trim-both s))
         (len (string-length t)))
    (if (and (>= len 2)
             (or (and (char=? (string-ref t 0) #\") (char=? (string-ref t (- len 1)) #\"))
                 (and (char=? (string-ref t 0) #\') (char=? (string-ref t (- len 1)) #\'))))
        (substring t 1 (- len 1))
        t)))

(define (string-join lst delimiter)
  (if (null? lst)
      ""
      (let loop ((rest (cdr lst)) (acc (car lst)))
        (if (null? rest)
            acc
            (loop (cdr rest) (string-append acc delimiter (car rest)))))))

(define (string-index str ch)
  (let ((len (string-length str)))
    (let loop ((i 0))
      (cond
        ((= i len) #f)
        ((char=? (string-ref str i) ch) i)
        (else (loop (+ i 1)))))))

(define (string-split-char str ch)
  (let ((len (string-length str)))
    (let loop ((i 0) (start 0) (acc '()))
      (cond
        ((= i len)
         (reverse (cons (substring str start len) acc)))
        ((char=? (string-ref str i) ch)
         (loop (+ i 1) (+ i 1) (cons (substring str start i) acc)))
        (else
         (loop (+ i 1) start acc))))))

(define (string-prefix? prefix str)
  (let ((plen (string-length prefix))
        (slen (string-length str)))
    (and (>= slen plen)
         (string=? prefix (substring str 0 plen)))))

(define (string-suffix? suffix str)
  (let ((plen (string-length suffix))
        (slen (string-length str)))
    (and (>= slen plen)
         (string=? suffix (substring str (- slen plen) slen)))))

(define (ensure-string x)
  (cond
    ((string? x) x)
    ((not x) "")
    ((symbol? x) (symbol->string x))
    (else
     (let ((out (open-output-string)))
       (display x out)
       (get-output-string out)))))

(define (hex-digit n)
  (string-ref "0123456789abcdef" (bitwise-and n #xf)))

(define (write-json-string s port)
  (let ((str (ensure-string s)))
    (write-char #\" port)
    (let ((len (string-length str)))
      (let loop ((i 0))
        (unless (= i len)
          (let* ((c (string-ref str i))
                 (code (char->integer c)))
            (cond
              ((char=? c #\") (display "\\\"" port))
              ((char=? c #\\) (display "\\\\" port))
              ((char=? c #\backspace) (display "\\b" port))
              ((char=? c #\page) (display "\\f" port))
              ((char=? c #\newline) (display "\\n" port))
              ((char=? c #\return) (display "\\r" port))
              ((char=? c #\tab) (display "\\t" port))
              ((< code 32)
               (display "\\u00" port)
               (write-char (hex-digit (bitwise-arithmetic-shift-right code 4)) port)
               (write-char (hex-digit code) port))
              (else
               (write-char c port))))
          (loop (+ i 1)))))
    (write-char #\" port)))

;; Separa linhas do frontmatter YAML (entre o primeiro --- e o segundo ---) e corpo do texto
(define (split-frontmatter-and-body content)
  (let ((lines (split-lines (strip-bom-and-cr content))))
    (let skip-leading ((lst lines))
      (cond
        ((null? lst) (cons '() lines))
        ((string=? (string-trim-both (car lst)) "")
         (skip-leading (cdr lst)))
        ((string=? (string-trim-both (car lst)) "---")
         (let collect ((rest (cdr lst)) (fm '()))
           (cond
             ((null? rest) (cons '() lines))
             ((string=? (string-trim-both (car rest)) "---")
              (cons (reverse fm) (cdr rest)))
             (else
              (collect (cdr rest) (cons (car rest) fm))))))
        (else
         (cons '() lines))))))

;; Extrai chave YAML (suporta valores inline e primeiro elemento de lista YAML)
(define (extract-fm-key fm-lines target-key)
  (let loop ((lst fm-lines))
    (if (null? lst)
        #f
        (let* ((raw (car lst))
               (trimmed (string-trim-both raw))
               (colon-idx (string-index trimmed #\:)))
          (if (and colon-idx
                   (not (string-prefix? "-" trimmed)))
              (let ((k (string-trim-both (substring trimmed 0 colon-idx)))
                    (v (strip-quotes (substring trimmed (+ colon-idx 1) (string-length trimmed)))))
                (if (string-ci=? k target-key)
                    (if (not (string=? v ""))
                        v
                        ;; Tenta apanhar o primeiro item caso seja uma lista YAML
                        (let list-loop ((sub (cdr lst)))
                          (if (null? sub)
                              ""
                              (let ((st (string-trim-both (car sub))))
                                (cond
                                  ((string=? st "") (list-loop (cdr sub)))
                                  ((string-prefix? "-" st)
                                   (strip-quotes (substring st 1 (string-length st))))
                                  (else ""))))))
                    (loop (cdr lst))))
              (loop (cdr lst)))))))

;; Extrai lista de tags (inline com vírgulas ou lista YAML multilinha) dentro do frontmatter
(define (extract-fm-tags fm-lines)
  (let loop ((lst fm-lines) (collecting? #f) (acc '()))
    (if (null? lst)
        (string-join (reverse acc) ", ")
        (let* ((trimmed (string-trim-both (car lst)))
               (colon-idx (string-index trimmed #\:)))
          (cond
            (collecting?
             (cond
               ((string=? trimmed "")
                (loop (cdr lst) #t acc))
               ((string-prefix? "-" trimmed)
                (let ((item (strip-quotes (substring trimmed 1 (string-length trimmed)))))
                  (if (string=? item "")
                      (loop (cdr lst) #t acc)
                      (loop (cdr lst) #t (cons item acc)))))
               (else
                (string-join (reverse acc) ", "))))
            ((and colon-idx
                  (not (string-prefix? "-" trimmed))
                  (let ((k (string-trim-both (substring trimmed 0 colon-idx))))
                    (or (string-ci=? k "tags") (string-ci=? k "tag"))))
             (let ((val (string-trim-both (substring trimmed (+ colon-idx 1) (string-length trimmed)))))
               (if (string=? val "")
                   (loop (cdr lst) #t acc)
                   (let* ((parts (string-split-char val #\,))
                          (cleaned (filter (lambda (s) (not (string=? s "")))
                                           (map strip-quotes parts))))
                     (string-join cleaned ", ")))))
            (else
             (loop (cdr lst) #f acc)))))))

(define (all-digits? s)
  (let ((len (string-length s)))
    (and (> len 0)
         (let loop ((i 0))
           (or (= i len)
               (and (char-numeric? (string-ref s i))
                    (loop (+ i 1))))))))

(define (pad2 s)
  (if (= (string-length s) 1)
      (string-append "0" s)
      s))

;; Normaliza datas para ISO YYYY-MM-DD (suporta YYYY-MM-DD, YYYY-M-D, DD-MM-YYYY)
(define (normalize-date raw-date slug)
  (let ((d (string-trim-both (or raw-date ""))))
    (let ((parts (string-split-char d #\-)))
      (cond
        ((and (= (length parts) 3)
              (= (string-length (car parts)) 4)
              (all-digits? (car parts))
              (all-digits? (cadr parts))
              (all-digits? (caddr parts)))
         (string-append (car parts) "-" (pad2 (cadr parts)) "-" (pad2 (caddr parts))))
        ((and (= (length parts) 3)
              (= (string-length (caddr parts)) 4)
              (all-digits? (car parts))
              (all-digits? (cadr parts))
              (all-digits? (caddr parts)))
         (string-append (caddr parts) "-" (pad2 (cadr parts)) "-" (pad2 (car parts))))
        ;; Fallback a partir do prefixo do slug: YYYY-MM-DD_... ou YYYYMMDD_...
        ((and (>= (string-length slug) 10)
              (char=? (string-ref slug 4) #\-)
              (char=? (string-ref slug 7) #\-))
         (substring slug 0 10))
        ((and (>= (string-length slug) 8)
              (all-digits? (substring slug 0 8)))
         (string-append (substring slug 0 4) "-"
                        (substring slug 4 6) "-"
                        (substring slug 6 8)))
        (else "")))))

(define (slug->fallback-title slug)
  (let* ((underscore-idx (string-index slug #\_))
         (raw (if underscore-idx
                  (substring slug (+ underscore-idx 1) (string-length slug))
                  slug))
         (len (string-length raw))
         (out (open-output-string)))
    (let loop ((i 0))
      (if (= i len)
          (let ((res (string-trim-both (get-output-string out))))
            (if (> (string-length res) 0)
                (string-append (string (char-upcase (string-ref res 0)))
                               (substring res 1 (string-length res)))
                slug))
          (let ((c (string-ref raw i)))
            (write-char (if (or (char=? c #\-) (char=? c #\_)) #\space c) out)
            (loop (+ i 1)))))))

(define (extract-body-excerpt body-lines max-chars)
  (let* ((non-heading
          (filter (lambda (l)
                    (let ((t (string-trim-both l)))
                      (and (not (string=? t ""))
                           (not (string-prefix? "#" t))
                           (not (string-prefix? "<" t))
                           (not (string=? t "---")))))
                  body-lines))
         (joined (string-join (map string-trim-both non-heading) " "))
         (len (string-length joined)))
    (cond
      ((= len 0) "")
      ((<= len max-chars) joined)
      (else (string-append (substring joined 0 max-chars) "...")))))

(define (first-non-empty . vals)
  (let loop ((lst vals))
    (cond
      ((null? lst) "")
      ((and (string? (car lst)) (not (string=? (string-trim-both (car lst)) "")))
       (string-trim-both (car lst)))
      (else (loop (cdr lst))))))

(define (scan-directory dir base-section subfolder-name acc)
  (if (file-directory? dir)
      (let ((items (directory-list dir)))
        (let loop ((lst items) (current-acc acc))
          (if (null? lst)
              current-acc
              (let* ((item (car lst))
                     (item-str (if (symbol? item) (symbol->string item) item))
                     (path (string-append dir "/" item-str)))
                (cond
                  ((file-directory? path)
                   (loop (cdr lst) (scan-directory path base-section item-str current-acc)))
                  ((file-regular? path)
                   (if (string-suffix? ".md" item-str)
                       (let* ((len (string-length item-str))
                              (slug (substring item-str 0 (- len 3)))
                              (web-path (string-append "/" path)))
                         (if (string-ci=? slug "teste")
                             (loop (cdr lst) current-acc)
                             (let* ((file-content (or (read-file-string path) ""))
                                    (split (split-frontmatter-and-body file-content))
                                    (fm-lines (car split))
                                    (body-lines (cdr split))
                                    (fm-title (extract-fm-key fm-lines "title"))
                                    (title (first-non-empty fm-title (slug->fallback-title slug)))
                                    (fm-date (first-non-empty
                                               (extract-fm-key fm-lines "date")
                                               (extract-fm-key fm-lines "published")
                                               (extract-fm-key fm-lines "created")))
                                    (norm-date (normalize-date fm-date slug))
                                    (fm-summary (extract-fm-key fm-lines "summary"))
                                    (fm-desc (extract-fm-key fm-lines "description"))
                                    (summary (first-non-empty fm-summary fm-desc (extract-body-excerpt body-lines 140)))
                                    (image (first-non-empty
                                             (extract-fm-key fm-lines "image")
                                             (extract-fm-key fm-lines "cover")
                                             (extract-fm-key fm-lines "thumbnail")))
                                    (yaml-cat (extract-fm-key fm-lines "category"))
                                    (yaml-type (extract-fm-key fm-lines "type"))
                                    (effective-cat
                                     (string-downcase
                                      (first-non-empty
                                        yaml-cat
                                        yaml-type
                                        subfolder-name
                                        (if (string=? base-section "corpus") "colheita" base-section))))
                                    (effective-tags (extract-fm-tags fm-lines)))
                               (printf "Ficheiro detetado: ~a [sec: ~a, sub: ~a, cat: ~a, date: ~a]~n"
                                       path base-section subfolder-name effective-cat norm-date)
                               (loop (cdr lst)
                                     (cons (list
                                             (cons 'path web-path)
                                             (cons 'slug slug)
                                             (cons 'section base-section)
                                             (cons 'subfolder subfolder-name)
                                             (cons 'category effective-cat)
                                             (cons 'tags effective-tags)
                                             (cons 'title title)
                                             (cons 'date norm-date)
                                             (cons 'summary summary)
                                             (cons 'image image))
                                           current-acc)))))
                       (loop (cdr lst) current-acc)))
                  (else (loop (cdr lst) current-acc)))))))
      acc))

(define (entry-date a) (cdr (assoc 'date a)))
(define (entry-slug a) (cdr (assoc 'slug a)))

(define (entry>? a b)
  (let ((da (entry-date a))
        (db (entry-date b)))
    (cond
      ((string>? da db) #t)
      ((string<? da db) #f)
      (else (string>? (entry-slug a) (entry-slug b))))))

(define (get-unique-categories entries)
  (let loop ((lst entries) (acc '()))
    (if (null? lst)
        (reverse acc)
        (let ((cat (cdr (assoc 'category (car lst)))))
          (if (member cat acc)
              (loop (cdr lst) acc)
              (loop (cdr lst) (cons cat acc)))))))

(define (write-manifest-entry entry p)
  (let ((pairs
         (list
           (list "path" (cdr (assoc 'path entry)) #f)
           (list "slug" (cdr (assoc 'slug entry)) #f)
           (list "section" (cdr (assoc 'section entry)) #f)
           (list "subfolder" (cdr (assoc 'subfolder entry)) #f)
           (list "category" (cdr (assoc 'category entry)) #f)
           (list "tags" (cdr (assoc 'tags entry)) #f)
           (list "title" (cdr (assoc 'title entry)) #f)
           (list "date" (cdr (assoc 'date entry)) #f)
           (list "summary" (cdr (assoc 'summary entry)) #f)
           (list "image" (cdr (assoc 'image entry)) #t))))
    (display "    {\n" p)
    (for-each
      (lambda (item)
        (let ((key (car item))
              (val (cadr item))
              (last? (caddr item)))
          (display "      " p)
          (write-json-string key p)
          (display ": " p)
          (write-json-string val p)
          (display (if last? "\n" ",\n") p)))
      pairs)
    (display "    }" p)))

(define (write-manifest-file filename entries)
  (call-with-output-file filename
    (lambda (p)
      (display "{\n  \"artigos\": [\n" p)
      (let loop ((lst entries) (first? #t))
        (unless (null? lst)
          (unless first? (display ",\n" p))
          (write-manifest-entry (car lst) p)
          (loop (cdr lst) #f)))
      (display "\n  ]\n}\n" p))
    'replace))

(define (generate-manifest)
  (printf "A iniciar varredura recursiva completa do Scriptorium em Chez Scheme...~n")
  (let* ((sections '("corpus" "oficina" "escola" "sobre"))
         (entries
          (let loop ((secs sections) (acc '()))
            (if (null? secs)
                acc
                (let ((sec (car secs)))
                  (loop (cdr secs)
                        (scan-directory (string-append "md/" sec) sec "" acc)))))))
    (let ((sorted-entries (sort entry>? entries)))
      (write-manifest-file "manifest-all.json" sorted-entries)
      (printf "manifest-all.json gerado com sucesso (~a artigos)!~n" (length sorted-entries))

      (let* ((categories (get-unique-categories sorted-entries))
             (light-entries
              (let loop ((cats categories) (used-slugs '()) (acc '()))
                (if (null? cats)
                    (sort entry>? acc)
                    (let* ((cat (car cats))
                           (match (let find-first ((lst sorted-entries))
                                    (cond
                                      ((null? lst) #f)
                                      ((and (string=? (cdr (assoc 'category (car lst))) cat)
                                            (not (member (entry-slug (car lst)) used-slugs)))
                                       (car lst))
                                      (else (find-first (cdr lst)))))))
                      (if match
                          (loop (cdr cats)
                                (cons (entry-slug match) used-slugs)
                                (cons match acc))
                          (loop (cdr cats) used-slugs acc)))))))
        (write-manifest-file "manifest.json" light-entries)
        (printf "manifest.json leve gerado com sucesso (~a artigos)!~n" (length light-entries))))))

(guard (con [else (begin (display "Erro fatal na geração dos manifestos.\n") (display-condition con) (exit 255))])
  (generate-manifest))
