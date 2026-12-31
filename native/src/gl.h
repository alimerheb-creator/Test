// OpenGL functions, looked up when the program starts (desktop OpenGL 3.3 or OpenGL ES 3).
#pragma once
#include <cstddef>
#include <cstdint>
#ifdef _WIN32
#define GLAPI_CALL __stdcall
#else
#define GLAPI_CALL
#endif
typedef void GLvoid;
typedef unsigned int GLenum, GLuint, GLbitfield;
typedef int GLint, GLsizei;
typedef unsigned char GLboolean, GLubyte;
typedef float GLfloat;
typedef double GLdouble;
typedef char GLchar;
typedef ptrdiff_t GLintptr, GLsizeiptr;
typedef uint64_t GLuint64;
typedef struct __GLsync *GLsync;
#define GL_FUNCS(F) \
  F(void, ActiveTexture, (GLenum)) F(void, AttachShader, (GLuint, GLuint)) F(void, BindAttribLocation, (GLuint, GLuint, const GLchar *)) \
  F(void, BindBuffer, (GLenum, GLuint)) F(void, BindBufferBase, (GLenum, GLuint, GLuint)) F(void, BindFramebuffer, (GLenum, GLuint)) \
  F(void, BindRenderbuffer, (GLenum, GLuint)) F(void, BindTexture, (GLenum, GLuint)) F(void, BindVertexArray, (GLuint)) \
  F(void, BlendColor, (GLfloat, GLfloat, GLfloat, GLfloat)) F(void, BlendEquation, (GLenum)) F(void, BlendEquationSeparate, (GLenum, GLenum)) \
  F(void, BlendFunc, (GLenum, GLenum)) F(void, BlendFuncSeparate, (GLenum, GLenum, GLenum, GLenum)) \
  F(void, BlitFramebuffer, (GLint, GLint, GLint, GLint, GLint, GLint, GLint, GLint, GLbitfield, GLenum)) \
  F(void, BufferData, (GLenum, GLsizeiptr, const void *, GLenum)) F(void, BufferSubData, (GLenum, GLintptr, GLsizeiptr, const void *)) \
  F(GLenum, CheckFramebufferStatus, (GLenum)) F(void, Clear, (GLbitfield)) F(void, ClearBufferiv, (GLenum, GLint, const GLint *)) \
  F(void, ClearBufferuiv, (GLenum, GLint, const GLuint *)) F(void, ClearBufferfv, (GLenum, GLint, const GLfloat *)) \
  F(void, ClearColor, (GLfloat, GLfloat, GLfloat, GLfloat)) F(void, ClearStencil, (GLint)) F(GLenum, ClientWaitSync, (GLsync, GLbitfield, GLuint64)) \
  F(void, ColorMask, (GLboolean, GLboolean, GLboolean, GLboolean)) F(void, CompileShader, (GLuint)) \
  F(void, CompressedTexImage2D, (GLenum, GLint, GLenum, GLsizei, GLsizei, GLint, GLsizei, const void *)) \
  F(void, CompressedTexSubImage2D, (GLenum, GLint, GLint, GLint, GLsizei, GLsizei, GLenum, GLsizei, const void *)) \
  F(void, CopyTexSubImage2D, (GLenum, GLint, GLint, GLint, GLint, GLint, GLsizei, GLsizei)) F(GLuint, CreateProgram, (void)) \
  F(GLuint, CreateShader, (GLenum)) F(void, CullFace, (GLenum)) F(void, DeleteBuffers, (GLsizei, const GLuint *)) \
  F(void, DeleteFramebuffers, (GLsizei, const GLuint *)) F(void, DeleteProgram, (GLuint)) F(void, DeleteRenderbuffers, (GLsizei, const GLuint *)) \
  F(void, DeleteShader, (GLuint)) F(void, DeleteSync, (GLsync)) F(void, DeleteTextures, (GLsizei, const GLuint *)) \
  F(void, DeleteVertexArrays, (GLsizei, const GLuint *)) F(void, DepthFunc, (GLenum)) F(void, DepthMask, (GLboolean)) F(void, Disable, (GLenum)) \
  F(void, DisableVertexAttribArray, (GLuint)) F(void, DrawArrays, (GLenum, GLint, GLsizei)) \
  F(void, DrawArraysInstanced, (GLenum, GLint, GLsizei, GLsizei)) F(void, DrawBuffers, (GLsizei, const GLenum *)) \
  F(void, DrawElements, (GLenum, GLsizei, GLenum, const void *)) F(void, DrawElementsInstanced, (GLenum, GLsizei, GLenum, const void *, GLsizei)) \
  F(void, Enable, (GLenum)) F(void, EnableVertexAttribArray, (GLuint)) F(GLsync, FenceSync, (GLenum, GLbitfield)) F(void, Finish, (void)) \
  F(void, Flush, (void)) F(void, FramebufferRenderbuffer, (GLenum, GLenum, GLenum, GLuint)) \
  F(void, FramebufferTexture2D, (GLenum, GLenum, GLenum, GLuint, GLint)) F(void, FramebufferTextureLayer, (GLenum, GLenum, GLuint, GLint, GLint)) \
  F(void, FrontFace, (GLenum)) F(void, GenBuffers, (GLsizei, GLuint *)) F(void, GenFramebuffers, (GLsizei, GLuint *)) \
  F(void, GenRenderbuffers, (GLsizei, GLuint *)) F(void, GenTextures, (GLsizei, GLuint *)) F(void, GenVertexArrays, (GLsizei, GLuint *)) \
  F(void, GenerateMipmap, (GLenum)) F(void, GetActiveAttrib, (GLuint, GLuint, GLsizei, GLsizei *, GLint *, GLenum *, GLchar *)) \
  F(void, GetActiveUniform, (GLuint, GLuint, GLsizei, GLsizei *, GLint *, GLenum *, GLchar *)) F(GLint, GetAttribLocation, (GLuint, const GLchar *)) \
  F(GLenum, GetError, (void)) F(void, GetFloatv, (GLenum, GLfloat *)) F(void, GetIntegerv, (GLenum, GLint *)) \
  F(void, GetProgramInfoLog, (GLuint, GLsizei, GLsizei *, GLchar *)) F(void, GetProgramiv, (GLuint, GLenum, GLint *)) \
  F(void, GetShaderInfoLog, (GLuint, GLsizei, GLsizei *, GLchar *)) F(void, GetShaderiv, (GLuint, GLenum, GLint *)) \
  F(const GLubyte *, GetString, (GLenum)) F(GLuint, GetUniformBlockIndex, (GLuint, const GLchar *)) \
  F(GLint, GetUniformLocation, (GLuint, const GLchar *)) F(void, LineWidth, (GLfloat)) F(void, LinkProgram, (GLuint)) \
  F(void, PixelStorei, (GLenum, GLint)) F(void, PolygonOffset, (GLfloat, GLfloat)) F(void, ReadBuffer, (GLenum)) \
  F(void, ReadPixels, (GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, void *)) F(void, RenderbufferStorage, (GLenum, GLenum, GLsizei, GLsizei)) \
  F(void, RenderbufferStorageMultisample, (GLenum, GLsizei, GLenum, GLsizei, GLsizei)) F(void, Scissor, (GLint, GLint, GLsizei, GLsizei)) \
  F(void, ShaderSource, (GLuint, GLsizei, const GLchar *const *, const GLint *)) F(void, StencilFunc, (GLenum, GLint, GLuint)) \
  F(void, StencilMask, (GLuint)) F(void, StencilOp, (GLenum, GLenum, GLenum)) \
  F(void, StencilOpSeparate, (GLenum, GLenum, GLenum, GLenum)) \
  F(void, TexImage2D, (GLenum, GLint, GLint, GLsizei, GLsizei, GLint, GLenum, GLenum, const void *)) \
  F(void, TexImage3D, (GLenum, GLint, GLint, GLsizei, GLsizei, GLsizei, GLint, GLenum, GLenum, const void *)) \
  F(void, TexParameterf, (GLenum, GLenum, GLfloat)) F(void, TexParameteri, (GLenum, GLenum, GLint)) \
  F(void, TexSubImage2D, (GLenum, GLint, GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, const void *)) \
  F(void, TexSubImage3D, (GLenum, GLint, GLint, GLint, GLint, GLsizei, GLsizei, GLsizei, GLenum, GLenum, const void *)) \
  F(void, Uniform1f, (GLint, GLfloat)) F(void, Uniform2f, (GLint, GLfloat, GLfloat)) F(void, Uniform3f, (GLint, GLfloat, GLfloat, GLfloat)) \
  F(void, Uniform4f, (GLint, GLfloat, GLfloat, GLfloat, GLfloat)) F(void, Uniform1i, (GLint, GLint)) F(void, Uniform2i, (GLint, GLint, GLint)) \
  F(void, Uniform3i, (GLint, GLint, GLint, GLint)) F(void, Uniform4i, (GLint, GLint, GLint, GLint, GLint)) F(void, Uniform1ui, (GLint, GLuint)) \
  F(void, Uniform1fv, (GLint, GLsizei, const GLfloat *)) F(void, Uniform2fv, (GLint, GLsizei, const GLfloat *)) \
  F(void, Uniform3fv, (GLint, GLsizei, const GLfloat *)) F(void, Uniform4fv, (GLint, GLsizei, const GLfloat *)) \
  F(void, Uniform1iv, (GLint, GLsizei, const GLint *)) F(void, Uniform2iv, (GLint, GLsizei, const GLint *)) \
  F(void, Uniform3iv, (GLint, GLsizei, const GLint *)) F(void, Uniform4iv, (GLint, GLsizei, const GLint *)) \
  F(void, UniformBlockBinding, (GLuint, GLuint, GLuint)) F(void, UniformMatrix2fv, (GLint, GLsizei, GLboolean, const GLfloat *)) \
  F(void, UniformMatrix3fv, (GLint, GLsizei, GLboolean, const GLfloat *)) F(void, UniformMatrix4fv, (GLint, GLsizei, GLboolean, const GLfloat *)) \
  F(void, UseProgram, (GLuint)) F(void, VertexAttrib1f, (GLuint, GLfloat)) F(void, VertexAttrib2f, (GLuint, GLfloat, GLfloat)) \
  F(void, VertexAttrib3f, (GLuint, GLfloat, GLfloat, GLfloat)) F(void, VertexAttrib4f, (GLuint, GLfloat, GLfloat, GLfloat, GLfloat)) \
  F(void, VertexAttribDivisor, (GLuint, GLuint)) F(void, VertexAttribIPointer, (GLuint, GLint, GLenum, GLsizei, const void *)) \
  F(void, VertexAttribPointer, (GLuint, GLint, GLenum, GLboolean, GLsizei, const void *)) F(void, Viewport, (GLint, GLint, GLsizei, GLsizei)) \
  F(void, ColorMaski, (GLuint, GLboolean, GLboolean, GLboolean, GLboolean)) \
  F(void *, MapBufferRange, (GLenum, GLintptr, GLsizeiptr, GLbitfield)) F(GLboolean, UnmapBuffer, (GLenum)) \
  F(const GLubyte *, GetStringi, (GLenum, GLuint)) F(void, BindBufferRange, (GLenum, GLuint, GLuint, GLintptr, GLsizeiptr)) \
  F(void, StencilFuncSeparate, (GLenum, GLenum, GLint, GLuint))

struct GLTable {
#define F(R, N, P) R(GLAPI_CALL *N) P;
  GL_FUNCS(F)
#undef F
};
extern GLTable gl;
bool loadGL();       // false when something needed is missing
bool hasExt(const char *name);

namespace GLC {
enum : uint64_t {
// (Apple's headers have macros with these names)
#pragma push_macro("TRUE")
#pragma push_macro("FALSE")
#undef TRUE
#undef FALSE
#define X(n, v) n = v,
#include "gl_consts.inc"
#undef X
#pragma pop_macro("TRUE")
#pragma pop_macro("FALSE")
};
}
