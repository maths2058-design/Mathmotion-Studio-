\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{standalone}[2026/11/19 MathMotion compatibility standalone class]
\DeclareOption{preview}{}
\DeclareOption{varwidth}{}
\DeclareOption{crop}{}
\DeclareOption{border}{}
\DeclareOption*{\PassOptionsToClass{\CurrentOption}{article}}
\ProcessOptions\relax
\LoadClass{article}
\RequirePackage[active,tightpage]{preview}
\setlength{\PreviewBorder}{0.5pt}
\AtBeginDocument{\begin{preview}}
\AtEndDocument{\end{preview}}
\endinput
